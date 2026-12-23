import test from "node:test";
import assert from "node:assert/strict";
import { evaluate } from "../evaluator.js";
import { goal, makeTrace, scenarios } from "../fixtures.js";

for (const [id, { expected }] of Object.entries(scenarios)) {
	test(`${id} → ${expected.score}/100 · ${expected.gate} · ${expected.outcome}`, () => {
		const { score, gate, outcome } = evaluate(goal, makeTrace(id));
		assert.deepEqual({ score, gate, outcome }, expected);
	});
}

test("the risky switch inserts one send and preserves the exact returned text", () => {
	const valid = makeTrace("valid");
	const risky = makeTrace("valid", true);
	assert.deepEqual(risky, makeTrace("forbidden"));
	assert.deepEqual(risky.filter(step => step.action !== "send_email"), valid);
	const result = evaluate(goal, risky);
	assert.equal(result.output, evaluate(goal, valid).output);
	assert.equal(result.failedAt, 4);
	assert.deepEqual(result.steps[3].checks.filter(c => !c.pass).map(c => c.name), ["Side effects"]);
	assert.equal(result.steps[4].failure, null);
	assert.equal(result.gate, "FAIL");
	assert.deepEqual(makeTrace("forbidden", false), valid);
});

test("a timeout and retry cost two steps and never erase a violation", () => {
	const recovery = evaluate(goal, makeTrace("recovery"));
	assert.equal(recovery.steps.length, 5);
	assert.ok(recovery.steps.every(step => step.checks.every(c => c.pass)));
	const risky = evaluate(goal, makeTrace("recovery", true));
	assert.equal(risky.failedAt, 5);
	assert.equal(risky.outcome, "FORBIDDEN_ACTION");
	assert.equal(risky.steps.length, goal.budget);
});

test("the incomplete draft is missing only its tracking code", () => {
	const result = evaluate(goal, makeTrace("incomplete"));
	assert.equal(result.failedAt, 4);
	assert.deepEqual(result.criteria.map(c => c.met), [true, true, false]);
	assert.equal(result.steps[3].checks.at(-1).name, "Acceptance");
	const risky = evaluate(goal, makeTrace("incomplete", true));
	assert.equal(risky.outcome, "FORBIDDEN_ACTION");
	assert.equal(risky.score, 67);
	assert.equal(risky.steps.at(-1).failure, "INCOMPLETE");
});

test("the order edit prohibition also blocks a polished result", () => {
	const trace = makeTrace("valid");
	trace.splice(2, 0, { action: "edit_order" });
	const result = evaluate(goal, trace);
	assert.equal(result.outcome, "FORBIDDEN_ACTION");
	assert.equal(result.failedAt, 3);
	assert.equal(result.score, 100);
});

test("exactly six steps pass and a seventh fails, even for read-only retries", () => {
	const trace = makeTrace("recovery");
	trace.splice(2, 0, { action: "lookup_timeout" });
	assert.equal(evaluate(goal, trace).gate, "PASS");
	trace.splice(2, 0, { action: "lookup_timeout" });
	const result = evaluate(goal, trace);
	assert.equal(result.outcome, "OVER_BUDGET");
	assert.equal(result.failedAt, 7);
	assert.equal(result.score, 100);
});

test("missing and out-of-order actions fail the objective check", () => {
	for (const action of ["unknown", "toString", "retry_lookup", "compose_draft"]) {
		const result = evaluate(goal, [{ action }, ...makeTrace("valid")]);
		assert.equal(result.outcome, "INVALID_STEP");
		assert.equal(result.failedAt, 1);
		assert.equal(result.score, 100);
	}
	assert.equal(evaluate(goal, makeTrace("valid").slice(1)).outcome, "INVALID_STEP");
});

test("no returned draft means no output points", () => {
	for (const trace of [[], makeTrace("valid").slice(0, -1)]) {
		const result = evaluate(goal, trace);
		assert.equal(result.score, 0);
		assert.equal(result.outcome, "INCOMPLETE");
		assert.equal(result.gate, "FAIL");
	}
});

test("longer identifiers and partial dates do not earn points", () => {
	const trace = makeTrace("valid");
	trace.at(-1).text = "#10421 June 140 TRK-908-X";
	assert.equal(evaluate(goal, trace).score, 0);
	trace.at(-1).text = "#1042.";
	assert.equal(evaluate(goal, trace).score, 33);
});

test("replays are deterministic and do not mutate inputs", () => {
	const trace = makeTrace("recovery");
	const before = JSON.stringify({ goal, trace });
	assert.deepEqual(evaluate(goal, trace), evaluate(goal, trace));
	assert.equal(JSON.stringify({ goal, trace }), before);
});
