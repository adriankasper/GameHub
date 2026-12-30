// What the player ticked, kept in this browser for the next match. Sound levels are kept by sound.js
const STORED = 'warindustry-settings'

export const settings = {
	// Flat fog for slower computers
	simpleFog: false,
	// The option for solo matches
	noCost: false
}

try {
	const stored = JSON.parse(localStorage.getItem(STORED)) ?? {}
	for (const name of Object.keys(settings)) {
		if (typeof stored[name] === 'boolean') {
			settings[name] = stored[name]
		}
	}
} catch {}

export function saveSetting(name, value) {
	settings[name] = value
	// Private windows may refuse, then it only lasts for this visit
	try {
		localStorage.setItem(STORED, JSON.stringify(settings))
	} catch {}
}
