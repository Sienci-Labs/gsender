import {
	WORKFLOW_STATE_PAUSED,
	WORKFLOW_STATE_RUNNING,
} from "../../lib/Workflow";

// A feeder line normally gets its ok within milliseconds. One that has gone
// this long unanswered while the machine sits idle had its ok lost (a reset
// swallows them), and would otherwise block jogging until a reconnect.
export const STALE_FEEDER_MS = 5000;

const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

function isFeederStale(controller, now) {
	const { feeder } = controller;
	if (feeder.size() > 0) {
		return false;
	}
	if (controller.state?.status?.activeState !== "Idle") {
		return false;
	}
	return now - (controller.feederLastWriteAt ?? 0) >= STALE_FEEDER_MS;
}

/**
 * Why a jog stream may not run right now, or null when it may.
 *
 * The streamer consumes every ok while it runs, so it must not start while
 * anyone else is waiting on one: the feeder, or job lines sent before a pause.
 * When the workflow is idle the sender has been rewound and owes nothing.
 */
export function getJogBlockReason(controller, { now = Date.now(), log } = {}) {
	if (!controller.isOpen()) {
		return "not connected";
	}

	const { workflow, feeder, sender } = controller;
	if (workflow.state === WORKFLOW_STATE_RUNNING) {
		return "a job is running";
	}

	if (feeder.hasOutstanding()) {
		const { outstanding, outstandingCommands } = feeder.state;
		const first = outstandingCommands[0];
		if (isFeederStale(controller, now)) {
			log?.warn?.(
				`Clearing stale feeder state (${plural(outstanding, "command")} never acknowledged${first ? `, first: ${first}` : ""})`,
			);
			feeder.clearInFlight();
		} else {
			return `waiting on ${plural(outstanding, "command")}${first ? ` (${first})` : ""}`;
		}
	}

	if (workflow.state === WORKFLOW_STATE_PAUSED) {
		const { sent, received } = sender.state;
		if (received < sent) {
			return `job lines still in flight (sent ${sent}, received ${received})`;
		}
	}

	return null;
}
