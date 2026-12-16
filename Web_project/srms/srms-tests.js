/* =====================================================================
   srms-tests.js  –  SRMS Part 4, Q3: test cases (unit / controller /
   integration / system), 6+ per module. Open tests.html in a browser,
   or run "node srms/run-tests.js".
   ===================================================================== */
(function (SRMS) {
    "use strict";
    const S = SRMS;

    /* ---------------- test data (Fixture) ---------------- */
    function fixture(db) {
        const f = {};
        f.rooms = new S.InMemoryRepository();
        f.students = new S.InMemoryRepository();
        f.supervisors = new S.InMemoryRepository();
        f.maintenance = db ? new S.LocalStorageRepository(db, "issues", S.maintenanceMapper) : new S.InMemoryRepository();
        f.roomNeeds = new S.InMemoryRepository();
        f.announcements = new S.InMemoryRepository();
        f.feedback = new S.InMemoryRepository();
        f.emailLog = new S.InMemoryRepository();
        f.email = new S.EmailChannel("smtp.srms.test");
        f.notifications = new S.NotificationService(f.email, f.emailLog);
        f.auth = new S.AuthController(f.students, f.supervisors);
        f.a101 = new S.Room("A-101", "A", 1, 2); f.a102 = new S.Room("A-102", "A", 1, 2); f.b201 = new S.Room("B-201", "B", 2, 1);
        [f.a101, f.a102, f.b201].forEach(r => f.rooms.save(r));
        f.aisha = new S.ResidentStudent("145001", "Aisha Al-Harthi", "aisha@squ.edu.om", "Aisha#2026", "145001", "90000001", f.a101);
        f.maryam = new S.ResidentStudent("145002", "Maryam Al-Busaidi", "maryam@squ.edu.om", "Maryam#2026", "145002", "90000002", f.a102);
        f.noor = new S.ResidentStudent("145003", "Noor Al-Rawahi", "noor@squ.edu.om", "Noor#2026", "145003", "90000003", f.b201);
        [f.aisha, f.maryam, f.noor].forEach(s => f.students.save(s));
        f.fatma = new S.ResidenceSupervisor("S1", "Fatma Al-Kindi", "fatma@squ.edu.om", "Fatma#2026", "ST-01", "A");
        f.salma = new S.ResidenceSupervisor("S2", "Salma Al-Hinai", "salma@squ.edu.om", "Salma#2026", "ST-02", "B");
        [f.fatma, f.salma].forEach(s => f.supervisors.save(s));
        f.resident = s => new S.ResidentController(s, { maintenance: f.maintenance, roomNeeds: f.roomNeeds,
            announcements: f.announcements, feedback: f.feedback, supervisors: f.supervisors }, f.notifications);
        f.supervisor = s => new S.SupervisorController(s, { maintenance: f.maintenance, roomNeeds: f.roomNeeds,
            announcements: f.announcements, feedback: f.feedback, students: f.students }, f.notifications,
            new S.DashboardService(f.maintenance, f.roomNeeds));
        f.emailsTo = a => f.emailLog.findAll().filter(e => e.recipientEmail === a).length;
        return f;
    }
    /** Test doubles: a repository that cannot save (E2) and an email channel that is down. */
    class FailingRepository extends S.InMemoryRepository { save() { throw new Error("Database is not available"); } }
    class FailingChannel extends S.INotificationChannel { send() { return false; } }

    /* ---------------- helpers ---------------- */
    function check(ok, msg) { if (!ok) throw new Error(msg); }
    function expectError(part, fn) {
        try { fn(); } catch (e) {
            if (part && !String(e.message).includes(part)) throw new Error("Wrong message: " + e.message);
            return e.message;
        }
        throw new Error("No error was raised");
    }

    const cases = [];
    const add = (id, level, module, description, data, expected, body) =>
        cases.push({ id, level, module, description, data, expected, body });

    /* ---------------- Log In ---------------- */
    add("TC-L1", "Unit", "Log In", "User checks its own password (authenticate)",
        "aisha@squ.edu.om / \"Aisha#2026\" and \"wrong123\"", "true for the right password, false for the wrong one", () => {
        const f = fixture();
        check(f.aisha.authenticate("Aisha#2026") && !f.aisha.authenticate("wrong123"), "authenticate wrong");
        return "true / false";
    });
    add("TC-L2", "Controller", "Log In", "AuthController logs in a supervisor and refuses a wrong password",
        "fatma@squ.edu.om / \"Fatma#2026\"; aisha@squ.edu.om / \"wrong123\"", "Fatma logged in; error \"Wrong email or password\"", () => {
        const f = fixture();
        const u = f.auth.login("fatma@squ.edu.om", "Fatma#2026");
        check(u instanceof S.ResidenceSupervisor && f.auth.currentUser === u, "not logged in");
        const msg = expectError("Wrong email or password", () => f.auth.login("aisha@squ.edu.om", "wrong123"));
        return "Logged in: " + u.fullName + "; error: " + msg;
    });

    /* ---------------- Maintenance (Hajer Al-Saqri) ---------------- */
    add("TC-M1", "Unit", "Maintenance", "Create a valid maintenance request",
        "Aisha, issue [Plumbing], \"Water leaking under the sink\", urgency 1", "Request number MR-xxxx, status Pending", () => {
        const f = fixture();
        const r = f.aisha.createMaintenanceRequest(["Plumbing"], "Water leaking under the sink", 1);
        check(/^MR-\d{4}$/.test(r.requestNo) && r.status === "Pending" && r.student === f.aisha, "wrong request");
        return r.requestNo + ", status " + r.status;
    });
    add("TC-M2", "Unit", "Maintenance", "Wrong data and a wrong status change are refused",
        "urgency 6; no issue type; status Pending -> Completed", "3 errors; status stays Pending", () => {
        const f = fixture();
        expectError("Urgency must be from 1", () => f.aisha.createMaintenanceRequest(["Electrical"], "Lamp broken", 6));
        expectError("at least one type", () => f.aisha.createMaintenanceRequest([], "Lamp broken", 3));
        const r = f.aisha.createMaintenanceRequest(["Electrical"], "Lamp broken", 3);
        expectError("Cannot change status", () => r.updateStatus("Completed"));
        check(r.status === "Pending", "status changed");
        return "3 errors shown; status " + r.status;
    });
    add("TC-M3", "Controller", "Maintenance", "Submit a request with a PNG photo (UC1 + A1 accepted)",
        "[Plumbing, Furniture], \"Leak damaged the desk\", urgency 2, photo leak.png", "Saved with the photo; 1 email to Fatma (building A)", () => {
        const f = fixture();
        const r = f.resident(f.aisha).submitMaintenanceRequest(["Plumbing", "Furniture"], "Leak damaged the desk", 2, "leak.png", "PNG");
        check(f.maintenance.findById(r.requestNo) === r && r.photo && r.photo.fileName === "leak.png", "not saved");
        check(f.emailsTo("fatma@squ.edu.om") === 1 && f.emailsTo("salma@squ.edu.om") === 0, "wrong emails");
        return "Saved " + r.requestNo + " with leak.png; emails: Fatma 1, Salma 0";
    });
    add("TC-M4", "Controller", "Maintenance", "Submit a request with a PDF file (A1 rejected)",
        "[Electrical], \"No power\", urgency 1, report.pdf", "Error \"Only JPG or PNG images\"; nothing saved; no email", () => {
        const f = fixture();
        const msg = expectError("Only JPG or PNG images", () =>
            f.resident(f.aisha).submitMaintenanceRequest(["Electrical"], "No power", 1, "report.pdf", "PDF"));
        check(f.maintenance.findAll().length === 0 && f.emailLog.findAll().length === 0, "saved or sent");
        return "Error: " + msg + "; 0 saved; 0 emails";
    });
    add("TC-M5", "Integration", "Maintenance", "Database not available while saving (E2): controller + repository + notification",
        "[Internet], \"No Wi-Fi in room\", urgency 3; repository save fails", "Error \"Request could not be saved\"; no email", () => {
        const f = fixture();
        f.maintenance = new FailingRepository();
        const msg = expectError("Request could not be saved", () =>
            f.resident(f.aisha).submitMaintenanceRequest(["Internet"], "No Wi-Fi in room", 3));
        check(f.emailLog.findAll().length === 0 && f.aisha.maintenanceRequests.length === 0, "email sent or kept");
        return "Error: " + msg + "; 0 emails";
    });
    add("TC-M6", "Integration", "Maintenance", "Supervisor updates the status; student is emailed (UC6, FR3, FR11)",
        "Fatma: Pending -> In Progress -> Completed; then Completed -> Pending", "Completed; 2 emails to Aisha; last change refused", () => {
        const f = fixture();
        const r = f.resident(f.aisha).submitMaintenanceRequest(["Electrical"], "Socket sparks", 1);
        const sc = f.supervisor(f.fatma);
        sc.updateRequestStatus(r.requestNo, "In Progress");
        sc.updateRequestStatus(r.requestNo, "Completed");
        expectError("Cannot change status", () => sc.updateRequestStatus(r.requestNo, "Pending"));
        check(f.resident(f.aisha).trackRequest(r.requestNo).status === "Completed" && f.emailsTo("aisha@squ.edu.om") === 2, "wrong");
        return "Completed; emails to Aisha: 2; Completed -> Pending refused";
    });
    add("TC-M7", "System", "Maintenance", "End to end: student reports, supervisor sees it and starts work (UC11, UC1, UC10, UC6, UC2)",
        "Aisha logs in, submits [Plumbing] urgency 1; Fatma logs in, dashboard, sets In Progress; Aisha tracks", 
        "Dashboard 1 Pending; Aisha sees In Progress; Noor (building B) cannot see it", () => {
        const f = fixture();
        const s = f.auth.login("aisha@squ.edu.om", "Aisha#2026");
        const r = f.resident(s).submitMaintenanceRequest(["Plumbing"], "Toilet overflowing", 1);
        f.auth.logout();
        const sc = f.supervisor(f.auth.login("fatma@squ.edu.om", "Fatma#2026"));
        check(sc.viewDashboard()["Maintenance - Pending"] === 1 && sc.viewMaintenanceRequests().length === 1, "dashboard");
        sc.updateRequestStatus(r.requestNo, "In Progress");
        check(f.resident(s).trackRequest(r.requestNo).status === "In Progress", "old status");
        expectError("not found", () => f.resident(f.noor).trackRequest(r.requestNo));
        return "Dashboard Pending = 1; Aisha sees In Progress; Noor: not found";
    });

    /* ---------------- Room Needs (Hajer Al-Siyabi) ---------------- */
    add("TC-R1", "Unit", "Room Needs", "Create a valid room needs request",
        "Maryam, Desk, quantity 1, \"My desk is broken\"", "RN-xxxx, status Pending", () => {
        const f = fixture();
        const r = f.maryam.createRoomNeedsRequest(new S.RoomItem("Desk"), 1, "My desk is broken");
        check(/^RN-\d{4}$/.test(r.requestNo) && r.status === "Pending", "wrong");
        return r.requestNo + ", status " + r.status;
    });
    add("TC-R2", "Unit", "Room Needs", "Wrong room needs data is refused",
        "item \"Sofa\"; quantity 0; empty reason", "3 errors", () => {
        const f = fixture();
        expectError("Unknown room item", () => new S.RoomItem("Sofa"));
        expectError("Quantity", () => f.maryam.createRoomNeedsRequest(new S.RoomItem("Chair"), 0, "Need a chair"));
        expectError("reason", () => f.maryam.createRoomNeedsRequest(new S.RoomItem("Chair"), 1, "  "));
        return "3 errors shown";
    });
    add("TC-R3", "Controller", "Room Needs", "Student requests a room item (UC3, FR4)",
        "Maryam: Lamp, quantity 2, \"The room is dark at night\"", "Saved with status Pending", () => {
        const f = fixture();
        const r = f.resident(f.maryam).requestRoomItem(new S.RoomItem("Lamp"), 2, "The room is dark at night");
        check(f.roomNeeds.findById(r.requestNo) === r && r.status === "Pending", "not saved");
        return "Saved " + r.requestNo + ", Pending";
    });
    add("TC-R4", "Controller", "Room Needs", "Supervisor rejects without a reason",
        "Fatma rejects Maryam's request with note \"\"", "Error \"Please write the reason for rejecting\"; still Pending; no email", () => {
        const f = fixture();
        const r = f.resident(f.maryam).requestRoomItem(new S.RoomItem("Chair"), 1, "Chair leg broken");
        const msg = expectError("reason for rejecting", () => f.supervisor(f.fatma).reviewRoomNeeds(r.requestNo, false, ""));
        check(r.status === "Pending" && f.emailsTo("maryam@squ.edu.om") === 0, "changed");
        return "Error: " + msg + "; still Pending; 0 emails";
    });
    add("TC-R5", "Integration", "Room Needs", "Supervisor approves; student emailed; second decision refused (UC7, FR5, FR11)",
        "Fatma approves Wardrobe request, note \"Delivery on Sunday\", then tries to reject", "Approved with date; 1 email; second decision refused", () => {
        const f = fixture();
        const r = f.resident(f.maryam).requestRoomItem(new S.RoomItem("Wardrobe"), 1, "Door is broken");
        const sc = f.supervisor(f.fatma);
        sc.reviewRoomNeeds(r.requestNo, true, "Delivery on Sunday");
        expectError("already Approved", () => sc.reviewRoomNeeds(r.requestNo, false, "No"));
        check(r.status === "Approved" && r.decisionDate && f.emailsTo("maryam@squ.edu.om") === 1, "wrong");
        return "Approved, note \"" + r.decisionNote + "\"; 1 email; second decision refused";
    });
    add("TC-R6", "System", "Room Needs", "End to end: request, dashboard, rejection (UC11, UC3, UC10, UC7)",
        "Maryam asks for 1 Chair; Fatma checks dashboard, rejects \"Chairs arrive next month\"", "Pending 1 then Rejected 1; Maryam emailed; Salma (building B) cannot review", () => {
        const f = fixture();
        const s = f.auth.login("maryam@squ.edu.om", "Maryam#2026");
        const r = f.resident(s).requestRoomItem(new S.RoomItem("Chair"), 1, "Chair is broken");
        const sc = f.supervisor(f.auth.login("fatma@squ.edu.om", "Fatma#2026"));
        check(sc.viewDashboard()["Room Needs - Pending"] === 1, "not on dashboard");
        expectError("not found", () => f.supervisor(f.salma).reviewRoomNeeds(r.requestNo, true, ""));
        sc.reviewRoomNeeds(r.requestNo, false, "Chairs arrive next month");
        check(sc.viewDashboard()["Room Needs - Rejected"] === 1 && f.emailsTo("maryam@squ.edu.om") === 1, "not rejected");
        return "Pending 1 -> Rejected 1; Maryam emailed; Salma: not found";
    });

    /* ---------------- Announcements (Toqa Al-Sinawi) ---------------- */
    add("TC-A1", "Unit", "Announcements", "Create a valid announcement",
        "Fatma: \"Water cut on Sunday\", \"Water will be cut from 8:00 to 12:00 in Building A for pipe repairs.\"", "AN-xxxx, today's date, summary = title + 60 characters + \"...\"", () => {
        const f = fixture();
        const a = f.fatma.publishAnnouncement("Water cut on Sunday", "Water will be cut from 8:00 to 12:00 in Building A for pipe repairs.");
        check(/^AN-\d{4}$/.test(a.announcementId) && a.publishDate === new Date().toISOString().slice(0, 10), "id/date");
        check(a.getSummary().startsWith("Water cut on Sunday - ") && a.getSummary().endsWith("..."), "summary");
        return a.announcementId + "; summary: " + a.getSummary();
    });
    add("TC-A2", "Unit", "Announcements", "Wrong announcement data is refused",
        "empty title; title of 101 characters; empty text", "3 errors", () => {
        const f = fixture();
        expectError("Title is required", () => f.fatma.publishAnnouncement(" ", "Text"));
        expectError("at most 100", () => f.fatma.publishAnnouncement("T".repeat(101), "Text"));
        expectError("text is required", () => f.fatma.publishAnnouncement("Title", ""));
        return "3 errors shown";
    });
    add("TC-A3", "Controller", "Announcements", "Supervisor publishes; every student emailed (UC8, FR6, FR11)",
        "Fatma: \"Fire drill\", \"Fire drill on Tuesday at 10:00. Please leave by the stairs.\"", "Saved; 3 emails (Aisha, Maryam, Noor)", () => {
        const f = fixture();
        const a = f.supervisor(f.fatma).publishAnnouncement("Fire drill", "Fire drill on Tuesday at 10:00. Please leave by the stairs.");
        check(f.announcements.findById(a.getId()) === a, "not saved");
        check(["aisha", "maryam", "noor"].every(n => f.emailsTo(n + "@squ.edu.om") === 1), "not all emailed");
        return "Saved " + a.getId() + "; 3 emails";
    });
    add("TC-A4", "Controller", "Announcements", "Student views announcements, newest first (UC4, FR7)",
        "Fatma publishes \"Gym opens\" then \"Lift maintenance\"; Noor opens the list", "2 announcements, \"Lift maintenance\" first", () => {
        const f = fixture(); const sc = f.supervisor(f.fatma);
        sc.publishAnnouncement("Gym opens", "The gym opens at 6:00.");
        sc.publishAnnouncement("Lift maintenance", "The lift is closed on Monday.");
        const l = f.resident(f.noor).viewAnnouncements();
        check(l.length === 2 && l[0].title === "Lift maintenance", "order");
        return "2 announcements; first: " + l[0].title;
    });
    add("TC-A5", "Integration", "Announcements", "Email service is down while publishing (controller + NotificationService + channel)",
        "Channel that cannot send; Fatma publishes \"Holiday\"", "Announcement saved; 3 email records saved as not sent", () => {
        const f = fixture();
        f.notifications.setChannel(new FailingChannel());
        const a = f.supervisor(f.fatma).publishAnnouncement("Holiday", "The office is closed on Thursday.");
        const notSent = f.emailLog.findAll().filter(e => !e.isSent()).length;
        check(f.announcements.findById(a.getId()) && notSent === 3, "wrong");
        return "Announcement saved; " + notSent + " emails saved as not sent";
    });
    add("TC-A6", "System", "Announcements", "End to end: supervisor publishes, student logs in and reads it (UC11, UC8, UC4)",
        "Fatma publishes \"Cleaning day\"; Aisha logs in and opens Announcements", "Aisha sees \"Cleaning day\" and has an email", () => {
        const f = fixture();
        f.supervisor(f.auth.login("fatma@squ.edu.om", "Fatma#2026")).publishAnnouncement("Cleaning day", "Rooms will be cleaned on Saturday morning.");
        f.auth.logout();
        const rc = f.resident(f.auth.login("aisha@squ.edu.om", "Aisha#2026"));
        check(rc.viewAnnouncements()[0].title === "Cleaning day" && f.emailsTo("aisha@squ.edu.om") === 1, "not seen");
        return "Aisha sees \"Cleaning day\"; 1 email";
    });

    /* ---------------- Feedback (Rawan Al-Zadjali) ---------------- */
    add("TC-F1", "Unit", "Feedback", "Create feedback and give a rating",
        "Noor: Food, \"Dinner was cold\", rating 2", "FB-xxxx with rating 2", () => {
        const f = fixture();
        const fb = f.noor.createFeedback("Food", "Dinner was cold"); fb.addRating(2);
        check(fb.rating.stars === 2 && fb.rating.isValid(), "rating");
        return fb.getId() + ", rating 2";
    });
    add("TC-F2", "Unit", "Feedback", "Wrong feedback data is refused",
        "rating 6; comment of 501 characters; service \"Gym\"", "3 errors", () => {
        const f = fixture();
        const fb = f.noor.createFeedback("Supervisors", "Very helpful");
        expectError("from 1 to 5", () => fb.addRating(6));
        check(fb.rating === null, "rating kept");
        expectError("at most 500", () => f.noor.createFeedback("Food", "x".repeat(501)));
        expectError("Unknown service", () => f.noor.createFeedback("Gym", "Nice"));
        return "3 errors shown; no rating kept";
    });
    add("TC-F3", "Controller", "Feedback", "Student submits feedback without a rating (UC5, FR8)",
        "Aisha: Residence services, \"Laundry machines often broken\", no rating", "Saved; rating empty", () => {
        const f = fixture();
        const fb = f.resident(f.aisha).submitFeedback("Residence services", "Laundry machines often broken", null);
        check(f.feedback.findById(fb.getId()) === fb && fb.rating === null, "wrong");
        return "Saved " + fb.getId() + ", no rating";
    });
    add("TC-F4", "Controller", "Feedback", "Student submits feedback with a rating (UC5 + UC13)",
        "Maryam: Supervisors, \"Quick response\", rating 5", "Saved with rating 5", () => {
        const f = fixture();
        const fb = f.resident(f.maryam).submitFeedback("Supervisors", "Quick response", 5);
        check(f.feedback.findById(fb.getId()).rating.stars === 5, "rating");
        return "Saved " + fb.getId() + ", rating 5";
    });
    add("TC-F5", "Integration", "Feedback", "Average rating of a service (FR9)",
        "Food: Aisha 4, Maryam 5, Noor no rating; Supervisors: none", "Food 4.5; Supervisors 0", () => {
        const f = fixture();
        f.resident(f.aisha).submitFeedback("Food", "Good lunch", 4);
        f.resident(f.maryam).submitFeedback("Food", "Great breakfast", 5);
        f.resident(f.noor).submitFeedback("Food", "Too salty", null);
        const sc = f.supervisor(f.fatma);
        check(sc.averageRating("Food") === 4.5 && sc.averageRating("Supervisors") === 0, "average");
        return "Food " + sc.averageRating("Food") + "; Supervisors " + sc.averageRating("Supervisors");
    });
    add("TC-F6", "System", "Feedback", "End to end: two students give feedback, supervisor reads it (UC11, UC5, UC13, UC9)",
        "Aisha: Food 3; Noor: Food 5 + Supervisors \"Kind staff\"; Fatma opens feedback", "3 feedback; Food average 4", () => {
        const f = fixture();
        f.resident(f.auth.login("aisha@squ.edu.om", "Aisha#2026")).submitFeedback("Food", "Okay", 3);
        const noor = f.resident(f.auth.login("noor@squ.edu.om", "Noor#2026"));
        noor.submitFeedback("Food", "Excellent", 5);
        noor.submitFeedback("Supervisors", "Kind staff", null);
        const sc = f.supervisor(f.auth.login("fatma@squ.edu.om", "Fatma#2026"));
        check(sc.viewFeedback().length === 3 && sc.averageRating("Food") === 4, "wrong");
        return "3 feedback; Food average " + sc.averageRating("Food");
    });

    /* ---------------- Website database (LocalStorageRepository) ---------------- */
    add("TC-D1", "Integration", "Maintenance", "Request saved in the website database and read back (LocalStorageRepository, \"issues\" table)",
        "Aisha submits [Electrical, Other], \"Door lock broken\", urgency 2, lock.jpg; Fatma sets In Progress", 
        "Row in \"issues\" with full_name, student_id, room_number, issue_type, urgency, status; read back with status In Progress", (env) => {
        if (!env.db) throw new Error("No database given");
        env.db._saveAll("issues", []);
        const f = fixture(env.db);
        const r = f.resident(f.aisha).submitMaintenanceRequest(["Electrical", "Other"], "Door lock broken", 2, "lock.jpg", "JPG");
        f.supervisor(f.fatma).updateRequestStatus(r.requestNo, "In Progress");
        const row = env.db.getAll("issues")[0];
        check(row.full_name === "Aisha Al-Harthi" && row.student_id === "145001" && row.room_number === "A-101" &&
              row.issue_type === "Electrical, Other" && row.urgency === 2 && row.photo === "lock.jpg", "row wrong");
        const back = f.maintenance.findById(r.requestNo);
        check(back.status === "In Progress" && back.student.fullName === "Aisha Al-Harthi", "read back wrong");
        env.db._saveAll("issues", []);
        return "Row id " + row.id + ": " + row.full_name + ", " + row.issue_type + ", urgency " + row.urgency +
               "; read back " + back.requestNo + " = " + back.status;
    });

    /** Runs every test case. env = { db } (the website database, for TC-D1). */
    SRMS.runTests = function (env) {
        env = env || {};
        return cases.map(c => {
            try { return Object.assign({}, c, { actual: String(c.body(env)), result: "Pass" }); }
            catch (e) { return Object.assign({}, c, { actual: "FAILED: " + e.message, result: "Fail" }); }
        });
    };
})(typeof module !== "undefined" ? (global.SRMS = global.SRMS || {}) : (window.SRMS = window.SRMS || {}));
