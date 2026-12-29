import { describe, expect, it } from "vitest";
import { parseGitDiff } from "../src/diff.js";

const SAMPLE = `diff --git a/src/app.ts b/src/app.ts
index 1111111..2222222 100644
--- a/src/app.ts
+++ b/src/app.ts
@@ -1,3 +1,4 @@
 export function app() {
-  return 1;
+  return 2;
+  // added
 }
diff --git a/db/migrations/001.sql b/db/migrations/001.sql
new file mode 100644
--- /dev/null
+++ b/db/migrations/001.sql
@@ -0,0 +1,2 @@
+create table t(id int);
+create index i on t(id);
`;

describe("parseGitDiff", () => {
  it("parses files, status and additions/deletions", () => {
    const parsed = parseGitDiff(SAMPLE);
    expect(parsed.files).toHaveLength(2);
    expect(parsed.additions).toBe(4);
    expect(parsed.deletions).toBe(1);

    const app = parsed.files[0];
    expect(app.path).toBe("src/app.ts");
    expect(app.status).toBe("modified");
    expect(app.additions).toBe(2);
    expect(app.deletions).toBe(1);

    const migration = parsed.files[1];
    expect(migration.path).toBe("db/migrations/001.sql");
    expect(migration.status).toBe("added");
    expect(migration.additions).toBe(2);
  });

  it("handles renames", () => {
    const diff = `diff --git a/a.ts b/b.ts
similarity index 90%
rename from a.ts
rename to b.ts
index 111..222 100644
--- a/a.ts
+++ b/b.ts
@@ -1 +1 @@
-old
+new
`;
    const parsed = parseGitDiff(diff);
    expect(parsed.files[0].status).toBe("renamed");
    expect(parsed.files[0].previousPath).toBe("a.ts");
    expect(parsed.files[0].path).toBe("b.ts");
  });
});
