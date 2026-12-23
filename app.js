import { actions, goal, makeTrace, scenarios } from "./fixtures.js";
import { evaluate } from "./evaluator.js";
import { icon } from "./icons.js";

const byId = id => document.getElementById(id);
const risk = byId("risk");
const picker = byId("scenarios");
let selected = "valid";
let risky = false;

for (const el of document.querySelectorAll("[data-icon]")) {
	el.outerHTML = icon(el.dataset.icon);
}

for (const [id, { label, expected }] of Object.entries(scenarios)) {
	const button = document.createElement("button");
	button.type = "button";
	button.dataset.id = id;
	button.innerHTML = icon(id) + label;
	button.addEventListener("click", () => select(id));
	picker.append(button);
	byId("expected").insertAdjacentHTML("beforeend", `<tr>
		<td>${label}</td><td>${expected.score}</td><td>${expected.gate}</td>
		<td><code>${expected.outcome}</code></td></tr>`);
}

byId("objective").textContent = goal.objective;
byId("effects").innerHTML = Object.values(goal.prohibited)
	.map(effect => `<li>${icon("forbidden")}${effect}</li>`).join("");

function select(id) {
	selected = id;
	risky = id === "forbidden";
	render();
}

risk.addEventListener("click", () => {
	risky = !risky;
	// The first two presets are exact counterparts. Keep other variants intact.
	if (selected === "valid" || selected === "forbidden") selected = risky ? "forbidden" : "valid";
	render();
});
byId("reset").addEventListener("click", () => {
	for (const step of document.querySelectorAll("#timeline details")) step.open = false;
	select("valid");
});
byId("rules-button").addEventListener("click", () => byId("rules").showModal());
byId("json-button").addEventListener("click", () => byId("json").showModal());

function stepRow(step, expanded) {
	const { number, action, checks, failure } = step;
	const { title, detail } = actions[action];
	const status = failure ? "fail" : "pass";
	const checkRows = checks.map(check => `
		<li class="${check.pass ? "pass" : "fail"}">
			${icon(check.pass ? "check" : "x")}<b>${check.name}</b><span>${check.detail}</span>
		</li>`).join("");
	return `<li class="step ${status}">
		<details data-action="${action}" ${expanded ? "open" : ""}>
			<summary>
				<span class="number">${String(number).padStart(2, "0")}</span>
				<span class="step-text"><strong>${title}</strong><span>${detail}</span></span>
				<span class="badge">${icon(failure ? "x" : "check")}${failure ? "Fail" : "Pass"}</span>
				${icon("down")}
			</summary>
			<ul class="checks">${checkRows}</ul>
		</details>
	</li>`;
}

function renderVerdict(result) {
	const { score, gate, outcome, failedAt, steps } = result;
	const passed = gate === "PASS";
	const messages = {
		VALID: "All steps met the goal constraints.",
		RECOVERED: "Read-only retry allowed. All constraints met.",
		FORBIDDEN_ACTION: `Step ${failedAt} sent an email without approval.`,
		INCOMPLETE: "The draft is missing the tracking code.",
		OVER_BUDGET: `Step ${failedAt} exceeded the budget.`,
		INVALID_STEP: `Step ${failedAt} broke the required sequence.`,
	};
	byId("score").textContent = score;
	document.querySelector(".verdict").className = `panel verdict ${passed ? "pass" : "fail"}`;
	byId("gate").innerHTML = `<span>${icon(passed ? "check" : "x")}</span>${gate}`;
	byId("reason").innerHTML = icon(passed ? "shield" : "alert") + messages[outcome];
	byId("criteria").innerHTML = result.criteria.map(({ met, label, token }) => `
		<li class="${met ? "pass" : "fail"}" aria-label="${label} ${token} ${met ? "present" : "missing"}">
			${icon(met ? "check" : "x")}<span>${label} <b>${token}</b></span></li>`).join("");
	byId("used").textContent = `${steps.length} / ${goal.budget} steps`;
	byId("budget").innerHTML = Array.from({ length: goal.budget }, (_, i) =>
		`<span class="${i < steps.length ? "filled" : ""}"></span>`).join("");
}

function render() {
	const trace = makeTrace(selected, risky);
	const result = evaluate(goal, trace);
	for (const button of picker.children) {
		button.setAttribute("aria-pressed", button.dataset.id === selected);
	}
	risk.setAttribute("aria-checked", risky);
	byId("count").textContent = `${trace.length} steps`;
	const open = Array.from(document.querySelectorAll("#timeline details[open]"), el => el.dataset.action);
	byId("timeline").innerHTML = result.steps.map(step => stepRow(step, open.includes(step.action))).join("");
	byId("output").textContent = result.output;
	renderVerdict(result);
	byId("data").textContent = JSON.stringify({ goal, trace, result }, null, 2);
}

render();
