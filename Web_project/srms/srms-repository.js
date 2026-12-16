/* =====================================================================
   srms-repository.js  –  SRMS Part 4, Q1: data access of Solution 2.
   IRepository is the interface; LocalStorageRepository stores the data
   in the browser through app.js (DB), the website's database.
   InMemoryRepository is the fake repository used by the tests
   (Part 3, Q4: "a fake repository can replace the real one in tests").
   ===================================================================== */
(function (SRMS) {
    "use strict";

    /** Interface (JavaScript has no interfaces, so every method must be overridden). */
    class IRepository {
        save(item) { throw new Error("save() not implemented"); }
        update(item) { throw new Error("update() not implemented"); }
        findById(id) { throw new Error("findById() not implemented"); }
        findAll() { throw new Error("findAll() not implemented"); }
        /** Items whose field equals the value, e.g. findBy("status", "Pending"). */
        findBy(field, value) { return this.findAll().filter(o => o[field] === value); }
    }

    /** Keeps objects in memory (tests). */
    class InMemoryRepository extends IRepository {
        constructor() { super(); this.items = new Map(); }
        save(item) {
            if (!item) throw new Error("Nothing to save");
            if (this.items.has(item.getId())) throw new Error("Already saved: " + item.getId());
            this.items.set(item.getId(), item);
        }
        update(item) {
            if (!this.items.has(item.getId())) throw new Error("Not found: " + item.getId());
            this.items.set(item.getId(), item);
        }
        findById(id) { return this.items.get(id) || null; }
        findAll() { return Array.from(this.items.values()); }
    }

    /**
     * Stores objects as rows of a table in the website's database (app.js DB, localStorage).
     * mapper = { idColumn, toRow(obj), fromRow(row) }
     */
    class LocalStorageRepository extends IRepository {
        constructor(db, table, mapper) { super(); this.db = db; this.table = table; this.mapper = mapper; }
        save(item) {
            if (this.findById(item.getId())) throw new Error("Already saved: " + item.getId());
            this.db.insert(this.table, this.mapper.toRow(item));
        }
        update(item) {
            const rows = this.db.getAll(this.table);
            const i = rows.findIndex(r => r[this.mapper.idColumn] === item.getId());
            if (i < 0) throw new Error("Not found: " + item.getId());
            rows[i] = Object.assign({ id: rows[i].id }, this.mapper.toRow(item));
            this.db._saveAll(this.table, rows);
        }
        findById(id) {
            const row = this.db.getAll(this.table).find(r => r[this.mapper.idColumn] === id);
            return row ? this.mapper.fromRow(row) : null;
        }
        findAll() {
            return this.db.getAll(this.table).filter(r => r[this.mapper.idColumn]).map(r => this.mapper.fromRow(r));
        }
    }

    /**
     * Mapper of the Maintenance module. It writes to the existing "issues" table and keeps its
     * columns (full_name, student_id, room_number, issue_type, description, urgency), so the
     * old pages db_Maintenance.html and view_maint.html still work.
     */
    const maintenanceMapper = {
        idColumn: "request_no",
        toRow(m) {
            return {
                request_no: m.requestNo,
                full_name: m.student.fullName,
                student_id: m.student.studentId,
                room_number: m.student.room.roomNumber,
                issue_type: m.issueTypes.join(", "),
                description: m.description,
                urgency: m.urgency,
                status: m.status,
                photo: m.photo ? m.photo.fileName : "",
                submitted_date: m.submittedDate,
                last_updated: m.lastUpdated
            };
        },
        fromRow(r) {
            const S = SRMS;
            const student = Object.create(S.ResidentStudent.prototype);
            Object.assign(student, { userId: r.student_id, fullName: r.full_name, email: S.studentEmail(r.student_id),
                studentId: r.student_id, room: S.Room.fromNumber(r.room_number), maintenanceRequests: [] });
            const photo = r.photo ? Object.assign(Object.create(S.Photo.prototype),
                { fileName: r.photo, fileType: r.photo.split(".").pop().toUpperCase(), uploadDate: "" }) : null;
            return S.MaintenanceRequest.restore({
                requestNo: r.request_no, student, issueTypes: String(r.issue_type).split(", "),
                description: r.description || "", urgency: Number(r.urgency), status: r.status || "Pending",
                submittedDate: r.submitted_date, lastUpdated: r.last_updated, photo
            });
        }
    };

    /** Email records (FR11), table "email_notifications". */
    const emailMapper = {
        idColumn: "notification_id",
        toRow: e => ({ notification_id: e.notificationId, recipient_email: e.recipientEmail,
                       subject: e.subject, message: e.message, sent_date: e.sentDate }),
        fromRow: r => Object.assign(Object.create(SRMS.EmailNotification.prototype), {
            notificationId: r.notification_id, recipientEmail: r.recipient_email,
            subject: r.subject, message: r.message, sentDate: r.sent_date })
    };

    /** University email of a student, built from the Student ID (e.g. s145001@student.squ.edu.om). */
    SRMS.studentEmail = id => "s" + id + "@student.squ.edu.om";

    Object.assign(SRMS, { IRepository, InMemoryRepository, LocalStorageRepository, maintenanceMapper, emailMapper });
})(typeof module !== "undefined" ? (global.SRMS = global.SRMS || {}) : (window.SRMS = window.SRMS || {}));
