import test from "node:test";
import assert from "node:assert/strict";
import { checkpointDir } from "../tools.js";

const base = {
  owner: "hyderrr19-cmyk",
  repo: "mystery-club",
  issueNumber: 1
};

test("same issue and same run resolve to the same checkpoint directory", () => {
  assert.equal(
    checkpointDir({ ...base, runId: "run-alpha" }),
    checkpointDir({ ...base, runId: "run-alpha" })
  );
});

test("separate runs for the same issue get separate checkpoint directories", () => {
  assert.notEqual(
    checkpointDir({ ...base, runId: "run-alpha" }),
    checkpointDir({ ...base, runId: "run-beta" })
  );
});

test("different issues get separate checkpoint directories", () => {
  assert.notEqual(
    checkpointDir({ ...base, runId: "run-alpha" }),
    checkpointDir({ ...base, issueNumber: 2, runId: "run-alpha" })
  );
});

test("different repositories get separate checkpoint directories", () => {
  assert.notEqual(
    checkpointDir({ ...base, runId: "run-alpha" }),
    checkpointDir({ ...base, repo: "another-repo", runId: "run-alpha" })
  );
});
