/* =====================================================================
   srms-domain.js  –  SRMS Part 4, Q1: domain (entity) classes of the
   Solution 2 class diagram (Part 3). Information Expert + Creator.
   Works in the browser (window.SRMS) and in Node (global.SRMS).
   ===================================================================== */
(function (SRMS) {
    "use strict";

    const isBlank = s => s === undefined || s === null || String(s).trim() === "";
    const pad = n => String(n).padStart(4, "0");

    /* ---------------- User (abstract) ---------------- */
    class User {
        constructor(userId, fullName, email, password) {
            if (new.target === User) throw new TypeError("User is abstract");
            if (isBlank(userId) || isBlank(fullName) || isBlank(email) || isBlank(password))
                throw new Error("User id, full name, email and password are required");
            if (!String(email).includes("@")) throw new Error("Invalid email: " + email);
            this.userId = String(userId);
            this.fullName = String(fullName).trim();
            this.email = String(email).trim();
            this._password = String(password);
        }
        /** Information Expert: the user checks its own password. */
        authenticate(password) { return this._password === password; }
        getId() { return this.userId; }
        getEmail() { return this.email; }
    }

    /* ---------------- Room ---------------- */
    /** Aggregation: Room <>-- ResidentStudent (1 to 1..*). */
    class Room {
        constructor(roomNumber, building, floor, capacity) {
            if (isBlank(roomNumber) || isBlank(building)) throw new Error("Room number and building are required");
            if (!(capacity >= 1)) throw new Error("Capacity must be at least 1");
            this.roomNumber = String(roomNumber).trim();
            this.building = String(building).trim();
            this.floor = floor;
            this.capacity = capacity;
            this.residents = [];
        }
        /** Builds a room from the number typed in the form, e.g. "A-101" -> building A, floor 1. */
        static fromNumber(roomNumber) {
            const n = String(roomNumber || "").trim();
            const m = n.match(/^([A-Za-z]+)[- ]?(\d)(\d*)$/);
            return m ? new Room(n.toUpperCase(), m[1].toUpperCase(), Number(m[2]), 2) : new Room(n, "Main", 0, 2);
        }
        hasCapacity() { return this.residents.length < this.capacity; }
        addResident(s) {
            if (!this.hasCapacity()) throw new Error("Room " + this.roomNumber + " is full");
            this.residents.push(s);
        }
        getId() { return this.roomNumber; }
    }

    /* ---------------- ResidentStudent ---------------- */
    class ResidentStudent extends User {
        constructor(userId, fullName, email, password, studentId, phoneNumber, room) {
            super(userId, fullName, email, password);
            if (!/^\d{6}$/.test(String(studentId || "").trim())) throw new Error("Student ID must be 6 digits");
            if (!room) throw new Error("A resident student must have a room");
            this.studentId = String(studentId).trim();
            this.phoneNumber = phoneNumber || "";
            this.room = room;
            this.maintenanceRequests = [];
            room.addResident(this);
        }
        /** Creator: the student creates the maintenance requests it submits (UC1, FR1). */
        createMaintenanceRequest(issueTypes, description, urgency) {
            return new MaintenanceRequest(this, issueTypes, description, urgency);
        }
        /** Creator: room needs request (UC3, FR4). */
        createRoomNeedsRequest(item, quantity, reason) { return new RoomNeedsRequest(this, item, quantity, reason); }
        /** Creator: feedback about a service (UC5, FR8). */
        createFeedback(serviceType, comment) { return new Feedback(this, serviceType, comment); }
        /** Keeps a request after it was saved, so the student can track it. */
        addSubmittedRequest(r) {
            if (r.student !== this) throw new Error("Not this student's request");
            if (!this.maintenanceRequests.includes(r)) this.maintenanceRequests.push(r);
        }
        /** Information Expert: finds one of its own requests (UC2, FR2). */
        findRequest(requestNo) { return this.maintenanceRequests.find(r => r.requestNo === requestNo) || null; }
        getRoom() { return this.room; }
    }

    /* ---------------- ResidenceSupervisor ---------------- */
    class ResidenceSupervisor extends User {
        constructor(userId, fullName, email, password, staffId, building) {
            super(userId, fullName, email, password);
            if (isBlank(staffId) || isBlank(building)) throw new Error("Staff ID and building are required");
            this.staffId = staffId;
            this.building = building;
        }
        /** Creator: announcements (UC8, FR6). */
        publishAnnouncement(title, text) { return new Announcement(this, title, text); }
        getBuilding() { return this.building; }
    }

    /* ---------------- Photo ---------------- */
    /** Composition: part of one MaintenanceRequest (0..1). */
    class Photo {
        constructor(fileName, fileType) {
            if (isBlank(fileName) || isBlank(fileType)) throw new Error("File name and file type are required");
            this.fileName = String(fileName);
            this.fileType = String(fileType).trim().toUpperCase();
            this.uploadDate = new Date().toISOString().slice(0, 10);
        }
        /** Only JPG and PNG images are accepted (Part 2, A1). */
        isValidType() { return ["JPG", "JPEG", "PNG"].includes(this.fileType); }
    }

    /* ---------------- MaintenanceRequest ---------------- */
    class MaintenanceRequest {
        constructor(student, issueTypes, description, urgency) {
            if (!Array.isArray(issueTypes) || issueTypes.length === 0)
                throw new Error("Please choose at least one type of issue");
            issueTypes.forEach(t => {
                if (!MaintenanceRequest.ISSUE_TYPES.includes(t)) throw new Error("Unknown type of issue: " + t);
            });
            urgency = Number(urgency);
            if (!Number.isInteger(urgency) || urgency < 1 || urgency > 5)
                throw new Error("Urgency must be from 1 (high) to 5 (low)");
            this.requestNo = "MR-" + pad(++MaintenanceRequest.counter);
            this.student = student;
            this.issueTypes = issueTypes.slice();
            this.description = isBlank(description) ? "" : String(description).trim();
            this.urgency = urgency;
            this.status = MaintenanceRequest.PENDING;
            this.submittedDate = new Date().toISOString();
            this.lastUpdated = this.submittedDate;
            this.photo = null;
        }
        /** Rebuilds a request read from storage. */
        static restore(d) {
            const r = Object.create(MaintenanceRequest.prototype);
            Object.assign(r, d);
            return r;
        }
        /** Creates the photo and keeps it only if it is JPG or PNG (A1). */
        attachPhoto(fileName, fileType) {
            const p = new Photo(fileName, fileType);
            if (!p.isValidType()) throw new Error("Only JPG or PNG images");
            this.photo = p;
            return p;
        }
        /** Status moves forward only: Pending -> In Progress -> Completed (FR3). */
        updateStatus(newStatus) {
            const ok = (this.status === "Pending" && newStatus === "In Progress") ||
                       (this.status === "In Progress" && newStatus === "Completed");
            if (!ok) throw new Error("Cannot change status from " + this.status + " to " + newStatus);
            this.status = newStatus;
            this.lastUpdated = new Date().toISOString();
        }
        getStatus() { return this.status; }
        getId() { return this.requestNo; }
    }
    MaintenanceRequest.ISSUE_TYPES = ["Electrical", "Plumbing", "Furniture", "Internet", "Other"];
    MaintenanceRequest.PENDING = "Pending";
    MaintenanceRequest.counter = 0;

    /* ---------------- RoomItem ---------------- */
    class RoomItem {
        constructor(itemType, description) {
            if (!RoomItem.ITEM_TYPES.includes(itemType)) throw new Error("Unknown room item: " + itemType);
            this.itemType = itemType;
            this.description = description || "";
        }
    }
    RoomItem.ITEM_TYPES = ["Bed", "Desk", "Chair", "Wardrobe", "Lamp", "Other"];

    /* ---------------- RoomNeedsRequest ---------------- */
    class RoomNeedsRequest {
        constructor(student, item, quantity, reason) {
            if (!item) throw new Error("Please choose a room item");
            quantity = Number(quantity);
            if (!Number.isInteger(quantity) || quantity < 1 || quantity > 5) throw new Error("Quantity must be from 1 to 5");
            if (isBlank(reason)) throw new Error("Please write the reason");
            this.requestNo = "RN-" + pad(++RoomNeedsRequest.counter);
            this.student = student;
            this.item = item;
            this.quantity = quantity;
            this.reason = String(reason).trim();
            this.status = "Pending";
            this.submittedDate = new Date().toISOString();
            this.decisionDate = null;
            this.decisionNote = "";
        }
        /** Supervisor approves a pending request (FR5). */
        approve(note) { this._decide("Approved", note); }
        /** Supervisor rejects; a reason is required (FR5). */
        reject(note) {
            if (isBlank(note)) throw new Error("Please write the reason for rejecting");
            this._decide("Rejected", note);
        }
        _decide(status, note) {
            if (this.status !== "Pending") throw new Error("Request " + this.requestNo + " was already " + this.status);
            this.status = status;
            this.decisionNote = isBlank(note) ? "" : String(note).trim();
            this.decisionDate = new Date().toISOString();
        }
        getStatus() { return this.status; }
        getId() { return this.requestNo; }
    }
    RoomNeedsRequest.counter = 0;

    /* ---------------- Announcement ---------------- */
    class Announcement {
        constructor(publisher, title, text) {
            if (isBlank(title)) throw new Error("Title is required");
            if (String(title).trim().length > Announcement.MAX_TITLE)
                throw new Error("Title must be at most " + Announcement.MAX_TITLE + " characters");
            if (isBlank(text)) throw new Error("Announcement text is required");
            this.announcementId = "AN-" + pad(++Announcement.counter);
            this.publisher = publisher;
            this.title = String(title).trim();
            this.text = String(text).trim();
            this.publishDate = new Date().toISOString().slice(0, 10);
        }
        /** Title + first 60 characters of the text. */
        getSummary() {
            const start = this.text.length > 60 ? this.text.slice(0, 60) + "..." : this.text;
            return this.title + " - " + start;
        }
        getId() { return this.announcementId; }
    }
    Announcement.MAX_TITLE = 100;
    Announcement.counter = 0;

    /* ---------------- Rating ---------------- */
    /** Composition: part of one Feedback (0..1). */
    class Rating {
        constructor(stars) { this.stars = Number(stars); }
        isValid() { return Number.isInteger(this.stars) && this.stars >= 1 && this.stars <= 5; }
    }

    /* ---------------- Feedback ---------------- */
    class Feedback {
        constructor(student, serviceType, comment) {
            if (!Feedback.SERVICE_TYPES.includes(serviceType)) throw new Error("Unknown service: " + serviceType);
            if (isBlank(comment)) throw new Error("Please write a comment");
            if (String(comment).trim().length > Feedback.MAX_COMMENT)
                throw new Error("Comment must be at most " + Feedback.MAX_COMMENT + " characters");
            this.feedbackId = "FB-" + pad(++Feedback.counter);
            this.student = student;
            this.serviceType = serviceType;
            this.comment = String(comment).trim();
            this.date = new Date().toISOString().slice(0, 10);
            this.rating = null;
        }
        /** Give Rating (UC13): kept only if 1–5. */
        addRating(stars) {
            const r = new Rating(stars);
            if (!r.isValid()) throw new Error("Rating must be from 1 to 5");
            this.rating = r;
            return r;
        }
        getRating() { return this.rating; }
        getId() { return this.feedbackId; }
    }
    Feedback.SERVICE_TYPES = ["Food", "Supervisors", "Residence services"];
    Feedback.MAX_COMMENT = 500;
    Feedback.counter = 0;

    /* ---------------- EmailNotification ---------------- */
    /** Record of an email sent through the Email Notification Service (FR11). */
    class EmailNotification {
        constructor(recipientEmail, subject, message) {
            this.notificationId = "EM-" + pad(++EmailNotification.counter);
            this.recipientEmail = recipientEmail;
            this.subject = subject;
            this.message = message;
            this.sentDate = null;
        }
        markSent() { this.sentDate = new Date().toISOString(); }
        isSent() { return this.sentDate !== null; }
        getId() { return this.notificationId; }
    }
    EmailNotification.counter = 0;

    Object.assign(SRMS, { User, Room, ResidentStudent, ResidenceSupervisor, Photo, MaintenanceRequest,
        RoomItem, RoomNeedsRequest, Announcement, Rating, Feedback, EmailNotification });
})(typeof module !== "undefined" ? (global.SRMS = global.SRMS || {}) : (window.SRMS = window.SRMS || {}));
