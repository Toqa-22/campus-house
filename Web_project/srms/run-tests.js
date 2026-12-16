/* Runs the SRMS test cases in Node: node srms/run-tests.js
   A small in-memory copy of app.js's DB is used as the website database. */
["srms-domain", "srms-repository", "srms-services", "srms-controllers", "srms-tests"].forEach(f => require("./" + f + ".js"));
const store = {};
const db = {
    getAll: t => JSON.parse(JSON.stringify(store[t] || [])),
    _saveAll: (t, rows) => { store[t] = JSON.parse(JSON.stringify(rows)); },
    insert(t, rec) {
        const rows = this.getAll(t);
        const row = Object.assign({ id: rows.reduce((m, r) => Math.max(m, r.id || 0), 0) + 1 }, rec);
        rows.push(row); this._saveAll(t, rows); return row;
    }
};
const results = SRMS.runTests({ db });
results.forEach(r => console.log(r.id.padEnd(6), r.level.padEnd(11), r.module.padEnd(13), r.result.padEnd(4), r.actual));
const pass = results.filter(r => r.result === "Pass").length;
console.log("\n" + pass + " / " + results.length + " test cases passed");
if (process.argv[2]) require("fs").writeFileSync(process.argv[2], JSON.stringify(results, null, 1));
process.exit(pass === results.length ? 0 : 1);
