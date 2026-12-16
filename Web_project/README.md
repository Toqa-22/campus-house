# campus-house
## SRMS – Part 4 (COMP3401)
The classes and controllers of our Part 3 design (Solution 2) are in `Web_project/srms/`:

| File | What it has |
|---|---|
| `srms-domain.js` | User, ResidentStudent, ResidenceSupervisor, Room, MaintenanceRequest, Photo, RoomItem, RoomNeedsRequest, Announcement, Feedback, Rating, EmailNotification |
| `srms-repository.js` | IRepository, LocalStorageRepository (website database via app.js), InMemoryRepository (tests), mappers |
| `srms-services.js` | INotificationChannel, EmailChannel (simulated), NotificationService, DashboardService |
| `srms-controllers.js` | AuthController, ResidentController, SupervisorController |
| `srms-tests.js`, `run-tests.js` | 28 test cases |

- **Run the tests:** open `Web_project/tests.html` in a browser, or run `node Web_project/srms/run-tests.js`. The tests use `test_` tables, so they never change the real data.
- **Maintenance page:** the form now goes through `ResidentController.submitMaintenanceRequest` (create → check photo → save → email supervisor), has an optional photo field (JPG/PNG), and shows the request number after submitting.
- **View All Issues** now also shows Request No and Status.
- Rows are still saved in the `issues` table with the same columns, so the old pages keep working.
