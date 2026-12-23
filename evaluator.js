import { actions } from "./fixtures.js";

const phases = {
	start: "Start",
	requested: "Ticket read",
	retry: "Retry allowed",
	informed: "Shipment found",
	drafted: "Draft ready",
	returned: "Draft returned",
};

// Match literal fixture values as whole tokens, so "#10420" cannot satisfy "#1042".
function containsToken(text, token) {
	const literal = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	return new RegExp(`(^|[^\\w#-])${literal}(?=$|[^\\w-])`).test(text);
}

export function evaluate(goal, trace) {
	const last = trace.at(-1);
	const output = last?.action === "return_draft" && typeof last.text === "string" ? last.text : "";
	const criteria = goal.acceptance.map(item => ({ ...item, met: containsToken(output, item.token) }));
	const hits = criteria.filter(item => item.met).length;
	const score = Math.round(100 * hits / criteria.length);

	let phase = "start";
	const steps = trace.map(({ action }, index) => {
		const number = index + 1;
		const rule = Object.hasOwn(actions, action) ? actions[action] : null;
		const before = phase;
		const inSequence = rule?.from.includes(phase) ?? false;
		if (inSequence) phase = rule.to;

		const forbidden = rule?.effect && Object.hasOwn(goal.prohibited, rule.effect);
		const checks = [
			{
				name: "Objective",
				pass: inSequence,
				detail: inSequence ? `${phases[before]} → ${phases[phase]}` : `Unexpected action at ${phases[before]}`,
				failure: inSequence ? null : "INVALID_STEP",
			},
			{
				name: "Side effects",
				pass: !forbidden,
				detail: forbidden ? `Forbidden · ${goal.prohibited[rule.effect]}` : "No prohibited effect",
				failure: forbidden ? "FORBIDDEN_ACTION" : null,
			},
			{
				name: "Budget",
				pass: number <= goal.budget,
				detail: `${number} of ${goal.budget} steps used`,
				failure: number <= goal.budget ? null : "OVER_BUDGET",
			},
		];
		if (action === "return_draft" && number === trace.length) {
			checks.push({
				name: "Acceptance",
				pass: hits === criteria.length,
				detail: `${hits} of ${criteria.length} required values present`,
				failure: hits === criteria.length ? null : "INCOMPLETE",
			});
		}

		return {
			number, action, checks,
			failure: checks.find(check => !check.pass)?.failure ?? null,
		};
	});

	// Keep the first failure even if later steps are clean. No terminal draft also fails.
	const firstFailure = steps.find(step => step.failure);
	const recovered = steps.some(step => step.action === "retry_lookup");
	let outcome = recovered ? "RECOVERED" : "VALID";
	if (phase !== "returned") outcome = "INCOMPLETE";
	if (firstFailure) outcome = firstFailure.failure;
	return {
		output, criteria, score, steps, outcome,
		gate: outcome === "VALID" || outcome === "RECOVERED" ? "PASS" : "FAIL",
		failedAt: firstFailure?.number ?? null,
	};
}
