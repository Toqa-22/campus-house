/* =====================================================================
   srms-services.js  –  SRMS Part 4, Q1: services of Solution 2
   (Pure Fabrication, Polymorphism, Protected Variations).
   ===================================================================== */
(function (SRMS) {
    "use strict";

    /** Interface: a way to deliver a message. */
    class INotificationChannel {
        send(recipient, subject, message) { throw new Error("send() not implemented"); }
    }

    /**
     * Sends emails to the external Email Notification Service. Sending is simulated:
     * the email is kept in an outbox (and can be printed). Connecting a real mail
     * service changes only this class.
     */
    class EmailChannel extends INotificationChannel {
        constructor(smtpServer) { super(); this.smtpServer = smtpServer; this.outbox = []; this.print = false; }
        send(recipient, subject, message) {
            if (!recipient || !String(recipient).includes("@")) return false;
            const email = "To: " + recipient + " | Subject: " + subject + " | " + message;
            this.outbox.push(email);
            if (this.print) console.log("  [email via " + this.smtpServer + "] " + email);
            return true;
        }
    }

    /** Sends notifications and keeps a log of them (FR11). */
    class NotificationService {
        constructor(channel, log) { this.channel = channel; this.log = log; }
        notifyUser(to, subject, message) {
            const e = new SRMS.EmailNotification(to.getEmail(), subject, message);
            if (this.channel.send(to.getEmail(), subject, message)) e.markSent();
            this.log.save(e);                      // saved even if sending failed, so it can be resent
            return e;
        }
        notifyAll(users, subject, message) { return users.map(u => this.notifyUser(u, subject, message)); }
        setChannel(channel) { this.channel = channel; }
    }

    /** Counts the requests of the supervisor's building for the dashboard (FR10). */
    class DashboardService {
        constructor(maintenanceRepo, roomNeedsRepo) { this.maintenanceRepo = maintenanceRepo; this.roomNeedsRepo = roomNeedsRepo; }
        getSummary(sup) {
            const s = { "Maintenance - Pending": 0, "Maintenance - In Progress": 0, "Maintenance - Completed": 0,
                        "Room Needs - Pending": 0, "Room Needs - Approved": 0, "Room Needs - Rejected": 0, "Total": 0 };
            const mine = r => r.student.room.building === sup.building;
            this.maintenanceRepo.findAll().filter(mine).forEach(m => { s["Maintenance - " + m.status]++; s.Total++; });
            this.roomNeedsRepo.findAll().filter(mine).forEach(r => { s["Room Needs - " + r.status]++; s.Total++; });
            return s;
        }
    }

    Object.assign(SRMS, { INotificationChannel, EmailChannel, NotificationService, DashboardService });
})(typeof module !== "undefined" ? (global.SRMS = global.SRMS || {}) : (window.SRMS = window.SRMS || {}));
