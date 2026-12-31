// What the player chose, kept in this browser for the next match. Sound levels are kept by sound.js
import {SETTINGS} from '../data.js'

const STORED = 'warindustry-settings'

export const settings = {
	// Flat fog for slower computers
	simpleFog: false,
	// For setting up a match
	testing: false,
	...Object.fromEntries(Object.entries(SETTINGS).map(([name, {start}]) => [name, start]))
}

const isValid = (name, value) => SETTINGS[name] ? SETTINGS[name].options.includes(value) : typeof value === 'boolean'

try {
	const stored = JSON.parse(localStorage.getItem(STORED)) ?? {}
	for (const name of Object.keys(settings)) {
		if (isValid(name, stored[name])) {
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

// What the host needs to know to start a match
export const matchSettings = () => Object.fromEntries(['testing', ...Object.keys(SETTINGS)].map(name => [name, settings[name]]))

// The settings of a match that aren't the normal ones, in words
export const unusual = chosen => [
	...Object.entries(SETTINGS).filter(([name, {start}]) => chosen[name] !== start).map(([name, {name: title, unit}]) => `${title} ${unit}${chosen[name]}`),
	...(chosen.testing ? ['Testing mode'] : [])
]
