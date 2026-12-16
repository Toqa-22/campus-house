/* =====================================================================
   srms-controllers.js  –  SRMS Part 4, Q2: the controllers of Solution 2
   (GRASP Controller: one controller per user role). Controllers hold no
   business rules; they delegate to the domain classes.
   ===================================================================== */
(function (SRMS) {
    "use strict";

    /** Log In (UC11). */
    class AuthController {
        constructor(students, supervisors) { this.students = students; this.supervisors = supervisors; this.currentUser = null; }
        login(email, password) {
            if (!email || !String(email).trim() || !password) throw new Error("Please enter your email and password");
            const e = String(email).trim();
            const u = this.students.findBy("email", e)[0] || this.supervisors.findBy("email", e)[0] || null;
            if (!u || !u.authenticate(password)) throw new Error("Wrong email or password");
            this.currentUser = u;
            return u;
        }
        logout() { this.currentUser = null; }
    }

    /** System events of the Resident Student (UC1–UC5, UC12, UC13). */
    class ResidentController {
        constructor(resident, repos, notifications) {
            if (!resident) throw new Error("Please log in first");
            this.resident = resident;
            this.r = repos;                       // { maintenance, roomNeeds, announcements, feedback, supervisors }
            this.notifications = notifications;
            // continue the request numbers after the ones already saved
            const nums = repos.maintenance.findAll().map(m => Number(String(m.requestNo).slice(3)) || 0);
            SRMS.MaintenanceRequest.counter = Math.max(SRMS.MaintenanceRequest.counter, ...nums, 0);
        }

        /** UC1 (FR1, FR11), same order as the sequence diagram: create, check photo (A1), save, email. */
        submitMaintenanceRequest(issueTypes, description, urgency, photoFileName, photoFileType) {
            const request = this.resident.createMaintenanceRequest(issueTypes, description, urgency); // E1
            if (photoFileName) request.attachPhoto(photoFileName, photoFileType);                      // A1
            try { this.r.maintenance.save(request); }
            catch (e) { throw new Error("Request could not be saved"); }                               // E2
            this.resident.addSubmittedRequest(request);
            const msg = this.resident.fullName + " (room " + this.resident.room.roomNumber + ") reported: " +
                issueTypes.join(", ") + ", urgency " + urgency + ". " + request.description;
            this._supervisorsOfMyBuilding().forEach(sup =>
                this.notifications.notifyUser(sup, "New maintenance request " + request.requestNo, msg));
            return request;
        }
        /** UC2 (FR2): only the student's own request. */
        trackRequest(requestNo) {
            const m = this.r.maintenance.findById(requestNo);
            if (!m || m.student.userId !== this.resident.userId) throw new Error("Request " + requestNo + " not found");
            return m;
        }
        /** "View All Issues" of this student, newest first. */
        viewMyRequests() {
            return this.r.maintenance.findAll().filter(m => m.student.userId === this.resident.userId)
                .sort((a, b) => (a.submittedDate < b.submittedDate ? 1 : -1));
        }
        /** UC3 (FR4). */
        requestRoomItem(item, quantity, reason) {
            const q = this.resident.createRoomNeedsRequest(item, quantity, reason);
            this.r.roomNeeds.save(q);
            return q;
        }
        /** UC4 (FR7): newest first. */
        viewAnnouncements() { return this.r.announcements.findAll().slice().reverse(); }
        /** UC5 + UC13 (FR8): stars may be null. */
        submitFeedback(serviceType, comment, stars) {
            const f = this.resident.createFeedback(serviceType, comment);
            if (stars !== null && stars !== undefined) f.addRating(stars);
            this.r.feedback.save(f);
            return f;
        }
        _supervisorsOfMyBuilding() {
            const list = this.r.supervisors.findBy("building", this.resident.room.building);
            return list.length ? list : this.r.supervisors.findAll();
        }
    }

    /** System events of the Residence Supervisor (UC6–UC10). */
    class SupervisorController {
        constructor(supervisor, repos, notifications, dashboard) {
            if (!supervisor) throw new Error("Please log in first");
            this.supervisor = supervisor;
            this.r = repos;                       // { maintenance, roomNeeds, announcements, feedback, students }
            this.notifications = notifications;
            this.dashboard = dashboard;
        }
        _mine(s) { return s.room.building === this.supervisor.building; }
        /** UC6 (FR3): most urgent first. */
        viewMaintenanceRequests() {
            return this.r.maintenance.findAll().filter(m => this._mine(m.student))
                .sort((a, b) => a.urgency - b.urgency || (a.submittedDate < b.submittedDate ? -1 : 1));
        }
        /** UC6 (FR3, FR11). */
        updateRequestStatus(requestNo, newStatus) {
            const m = this.r.maintenance.findById(requestNo);
            if (!m || !this._mine(m.student)) throw new Error("Request " + requestNo + " not found");
            m.updateStatus(newStatus);
            this.r.maintenance.update(m);
            this.notifications.notifyUser(m.student, "Request " + requestNo + " is now " + newStatus,
                "Your maintenance request " + requestNo + " status changed to " + newStatus + ".");
        }
        /** UC7 (FR5, FR11). */
        reviewRoomNeeds(requestNo, approve, note) {
            const q = this.r.roomNeeds.findById(requestNo);
            if (!q || !this._mine(q.student)) throw new Error("Request " + requestNo + " not found");
            if (approve) q.approve(note); else q.reject(note);
            this.r.roomNeeds.update(q);
            this.notifications.notifyUser(q.student, "Room needs request " + requestNo + " " + q.status,
                "Your request for " + q.quantity + " x " + q.item.itemType + " was " + q.status.toLowerCase() + "." +
                (q.decisionNote ? " Note: " + q.decisionNote : ""));
        }
        /** UC8 (FR6, FR11): every student is emailed. */
        publishAnnouncement(title, text) {
            const a = this.supervisor.publishAnnouncement(title, text);
            this.r.announcements.save(a);
            this.notifications.notifyAll(this.r.students.findAll(), "New announcement: " + a.title, a.text);
            return a;
        }
        /** UC9 (FR9). */
        viewFeedback() { return this.r.feedback.findAll(); }
        averageRating(serviceType) {
            const rated = this.r.feedback.findBy("serviceType", serviceType).filter(f => f.rating);
            if (!rated.length) return 0;
            return Math.round(rated.reduce((s, f) => s + f.rating.stars, 0) * 10 / rated.length) / 10;
        }
        /** UC10 (FR10). */
        viewDashboard() { return this.dashboard.getSummary(this.supervisor); }
    }

    Object.assign(SRMS, { AuthController, ResidentController, SupervisorController });
})(typeof module !== "undefined" ? (global.SRMS = global.SRMS || {}) : (window.SRMS = window.SRMS || {}));
