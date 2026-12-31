// Every balance value lives here, so playtesting never means searching through the code.
// Distances are metres, times are seconds, angles are radians

export const MAP = {cols: 240, rows: 140, cell: 2}
export const HQ_X = 200
export const TERRAIN_SPEED = [1, 0.6, 1.4, 0] // field, forest, road, lake

export const RULES = {
	orderQueue: 10, // how many orders can wait behind the current one
	bombardShots: 4, // artillery with more orders waiting moves on after these
	closeDetect: 5, // the only way to spot a vehicle in a forest
	coverMargin: 1, // how far trees have to reach beyond a vehicle to hide it, so a few of them are not enough
	revealTime: 3, // firing from a forest gives the position away
	silentMemory: 5, // how long a silent unit keeps answering an attacker
	wreckTime: 240, // of vehicles the enemy destroyed. Their owner can collect them
	scrapTime: 20, // of all other wrecks
	collectRange: 3,
	unloadRange: 5, // from the edge of the HQ or a depot
	engageExtra: 12, // how far beyond weapon range Attack goes after an enemy
	defendLeash: 12, // how far Defend strays from its post
	deliverRange: 8,
	// Materials per second for a finished forward position, the same for every building. Needs no power
	positionIncome: 1,
	centreBonus: 0.5, // what the position in the middle of the map earns on top
	altitude: 16, // of planes
	// Near the HQ or a depot vehicles are repaired: this share of their health per second, once nobody hit them for a while
	repair: {range: 14, share: 0.03, delay: 6}
}

// stock: how many of a kind can wait to be deployed. Factories stop making more until there is room
export const VEHICLES = {
	// Called scout in the game
	jeep: {
		name: 'Scout', cost: 50, time: 8, stock: 6, hp: 60, speed: 10, turn: 4, vision: 26, radius: 1.5,
		weapon: {range: 14, damage: 4, reload: 0.4, aim: 6, vsArmor: 0.25, vsBuilding: 0.1},
		scrap: 2 // so many wrecks turn it into a loaded supply truck
	},
	truck: {
		name: 'Supply truck', cost: 30, time: 10, stock: 6, hp: 90, speed: 7, turn: 2.5, vision: 14, radius: 1.7,
		cargo: 100
	},
	tank: {
		name: 'Tank', cost: 140, time: 25, stock: 6, hp: 300, speed: 5, turn: 1.8, vision: 20, radius: 2, armored: true,
		weapon: {range: 18, damage: 45, reload: 2.5, aim: 2, vsBuilding: 0.6}
	},
	artillery: {
		name: 'Artillery', cost: 220, time: 40, stock: 4, hp: 50, speed: 3, turn: 1, vision: 10, radius: 2,
		// fixed: the whole vehicle has to stop and face the target
		weapon: {range: 70, minRange: 12, damage: 75, reload: 8, aim: 1, fixed: true, shell: {speed: 35, scatter: 4, splash: 5, clears: 4}}
	},
	// Planes are gone after one flight. The recon plane is the only thing that sees into forests from afar
	recon: {name: 'Recon plane', cost: 60, time: 20, stock: 3, flight: {speed: 40, vision: 45, time: 30}},
	// Made for tanks standing close together. vsBuilding keeps it from replacing artillery
	bomber: {
		name: 'Bomber', cost: 180, time: 35, stock: 3,
		// turn: how tightly it curves. look: what it sees of its target, and for how long after the last bomb is dropped
		flight: {speed: 55, turn: 45, radius: 12, bombs: 10, look: {radius: 18, time: 3}},
		bomb: {damage: 115, splash: 6, clears: 0, fall: 0.9, vsBuilding: 0.1}
	}
}

export const HQ = {
	name: 'HQ', hp: 3000, vision: 28, radius: 6,
	// Stops jeeps from camping at the exit. Remove this line for an unarmed HQ
	weapon: {range: 20, damage: 6, reload: 0.25, aim: 4, vsArmor: 0.3, antiAir: 12}
}

export const STRUCTURES = {
	turret: {
		name: 'Turret', cost: 200, time: 30, hp: 400, vision: 28, radius: 3,
		// antiAir: how fast it turns to planes. One hit brings them down
		weapon: {range: 24, damage: 25, reload: 1, aim: 3, antiAir: 12}
	},
	radio: {name: 'Radio station', cost: 100, time: 30, hp: 250, vision: 75, radius: 3},
	depot: {name: 'Vehicle depot', cost: 200, time: 30, hp: 350, vision: 12, radius: 3}
}
// A construction site is nearly blind until it is finished, and weak: four scouts tear it down in time, three don't.
// Measured in sim.test.mjs, so change it together with the scout's weapon or the building times
export const UNFINISHED = {hp: 80, vision: 6}

// Owner of what belongs to neither player
export const NEUTRAL = 2
// A turret guards the middle position against both sides, or whoever gets there first could hold it until there are tanks.
// truce: how long its shield lasts from the start
export const CENTRE = {kind: 'turret', hp: 600, truce: 300}

export const FACTORY = {
	cols: 12, rows: 8, cell: 3,
	materials: 300,
	storage: 500,
	demolishRefund: 1,
	queueLimit: 8,
	// Free and finished at once, the player picks the spots
	start: ['generator', 'extractor', 'light']
}

// What whoever sets up a match can choose, for both sides alike. start is what the game is balanced for
export const SETTINGS = {
	income: {name: 'Materials income', about: 'What extractors and forward positions earn', options: [0.5, 1, 1.5, 2, 3, 5], start: 1, unit: '×'},
	speed: {name: 'Production speed', about: 'How fast machines, vehicles and forward positions are built', options: [0.5, 1, 1.5, 2, 3], start: 1, unit: '×'},
	materials: {name: 'Starting materials', about: 'Only 500 fit into the storage. With more, nothing is earned until some is spent', options: [300, 500, 1000, 2000], start: 300, unit: ''},
	army: {name: 'Army size', about: 'Vehicles on the battlefield, motor pools add to it', options: [20, 40, 60, 80], start: 40, unit: ''},
	// How many of each vehicle a side starts with
	jeep: {name: 'Scouts at the start', vehicle: true, options: [0, 1, 2, 3, 4, 5, 6], start: 2, unit: ''},
	truck: {name: 'Supply trucks at the start', vehicle: true, options: [0, 1, 2, 3, 4, 5, 6], start: 3, unit: ''},
	tank: {name: 'Tanks at the start', vehicle: true, options: [0, 1, 2, 3, 4, 5, 6], start: 0, unit: ''},
	artillery: {name: 'Artillery at the start', vehicle: true, options: [0, 1, 2, 3, 4, 5, 6], start: 0, unit: ''}
}

// Testing mode: what can be changed for each player, and how fast time can pass.
// lifts: this takes a normal rule away, so the menu shows the rule as switched off
export const MODS = {
	materials: {name: 'Infinite materials', about: 'Machines, vehicles and supplies cost nothing'},
	sight: {name: 'Fog of war', about: 'Switched off, the whole map is seen, even into forests. Vehicles see it as well and shoot at everything in range. Switched on again, unexplored land is hidden as before', lifts: true},
	instant: {name: 'Instant building', about: 'Machines, vehicles and forward positions are finished at once'},
	limits: {name: 'Army limit', about: 'Switched off, there can be any number of vehicles and motor pools', lifts: true},
	immortal: {name: 'Invincible', about: 'Vehicles, planes, positions and the HQ take no damage'}
}
// Seconds a shield can last that is put on a forward position. The last one is for ever, but Infinity isn't JSON
export const SHIELDS = [30, 60, 300, 1e9]
export const PACES = [0, 0.5, 1, 2, 4]

// What is recorded during a match, for the graphs after it. most: fixed top of the graph, least: its top is never lower
export const GRAPHS = {
	income: {title: 'Income', about: 'Materials earned per second', unit: '/s', least: 2},
	materials: {title: 'Materials in storage', about: 'Not spent yet', least: 100},
	production: {title: 'Production', about: 'What all vehicles built so far cost', least: 100},
	army: {title: 'Army', about: 'What the vehicles on the battlefield cost', least: 100},
	positions: {title: 'Forward positions', about: 'Finished ones', least: 2, steps: true},
	hq: {title: 'HQ health', about: 'What is left of it', unit: '%', most: 100}
}

// costStep: how much more each further one costs. With 150 and 75, opening with five extractors beat everything else.
// Now one or two with an early forward position do better, and more only pay off later
export const MACHINES = {
	generator: {name: 'Power generator', cost: 100, time: 10, w: 2, h: 2, supply: 10},
	extractor: {name: 'Resource extractor', cost: 200, costStep: 200, time: 15, w: 2, h: 2, power: 3, income: 1.5},
	storage: {name: 'Storage facility', cost: 100, time: 10, w: 2, h: 2, storage: 500},
	// army: more vehicles on the battlefield. stock: more of each kind waiting to be deployed. most: how many one player can have
	pool: {name: 'Motor pool', cost: 200, costStep: 100, time: 15, w: 2, h: 2, army: 10, stock: 2, most: 4},
	light: {name: 'Light vehicle factory', cost: 150, time: 15, w: 3, h: 2, power: 3, makes: ['jeep', 'truck']},
	heavy: {name: 'Heavy vehicle factory', cost: 300, time: 25, w: 3, h: 3, power: 6, makes: ['tank', 'artillery']},
	aircraft: {name: 'Aircraft factory', cost: 250, time: 20, w: 4, h: 2, power: 4, makes: ['recon', 'bomber']}
}

// The computer opponent. No level gets extra materials or sees through the fog, they only play better.
// machines and sites: [from which second it is wanted, what]. Generators are added when power runs short.
// Values of armies are in materials
export const AI = {
	easy: {
		name: 'Easy', about: 'Expands slowly and attacks late, in small groups',
		think: 4, // seconds between decisions
		machines: [[90, 'extractor'], [270, 'heavy'], [480, 'aircraft']],
		sites: [[180, 'turret'], [420, 'radio'], [600, 'turret'], [780, 'depot']],
		siteGuard: 1, // which share of the army it wants (see guard) is enough for another position
		centre: 0, // how many metres further it would go for the position in the centre
		siege: 5, // with so many tanks and artillery it goes for the neutral turret there
		raid: 0, // from how many metres away vehicles go for enemy construction sites
		behind: 1, // which share of an attack is enough while the enemy has more positions
		collectors: 1, // how many jeeps collect wrecks at once
		lookouts: 7, // how many places to search for positions
		scouts: 1, // how many jeeps do that at once
		jeeps: 4,
		heavies: ['tank', 'tank', 'tank', 'artillery'], // what heavy factories make, in turn
		army: 8, // most armed vehicles at once
		pools: 0, // motor pools it builds once the army is that large, each adds to it
		renews: false, // whether jeeps blow themselves up to make room for tanks once the army is that large
		guard: 30, guardLimit: 300, // army it wants before expanding further, per minute played. The limit applies after the first attack
		firstAttack: 540, wave: 300, waveGrowth: 100, waveLimit: 600,
		giveUp: 0, // retreats when less than this share of an attack is left
		repairs: false, // whether damaged vehicles rest near a workshop
		bombers: 1, bombWorth: 500, // planes kept ready, and what a group has to be worth to be bombed
		recons: 1, reconPause: 180 // planes kept ready, and seconds between flights
	},
	medium: {
		name: 'Medium', about: 'Takes positions and attacks regularly with tanks',
		think: 2,
		machines: [[0, 'extractor'], [150, 'extractor'], [210, 'heavy'], [360, 'aircraft'], [480, 'heavy']],
		sites: [[60, 'radio'], [140, 'turret'], [240, 'radio'], [340, 'depot'], [460, 'turret'], [600, 'radio'], [720, 'turret']],
		siteGuard: 0.6, centre: 200, siege: 4, raid: 80, behind: 0.8,
		collectors: 1,
		lookouts: 9,
		scouts: 2,
		jeeps: 4,
		heavies: ['tank', 'tank', 'tank', 'artillery'],
		army: 20,
		pools: 1,
		renews: true,
		guard: 60, guardLimit: 400,
		firstAttack: 270, wave: 550, waveGrowth: 250, waveLimit: 1800,
		giveUp: 0.25,
		repairs: true,
		bombers: 1, bombWorth: 380,
		recons: 1, reconPause: 100
	},
	hard: {
		name: 'Hard', about: 'Takes territory early and strikes with a large army of tanks',
		think: 0.7,
		machines: [[0, 'extractor'], [90, 'extractor'], [130, 'heavy'], [240, 'heavy'], [340, 'heavy'], [400, 'aircraft'], [440, 'extractor'], [660, 'extractor']],
		// Radio stations first, they earn the same for half the price
		sites: [[30, 'radio'], [60, 'radio'], [120, 'turret'], [200, 'radio'], [300, 'depot'], [450, 'turret'], [600, 'radio'], [750, 'turret'], [900, 'turret']],
		siteGuard: 0.7, centre: 400, siege: 5, raid: 120, behind: 0.6,
		collectors: 2,
		lookouts: 13,
		scouts: 2,
		jeeps: 2,
		heavies: ['tank', 'tank', 'tank', 'tank', 'tank', 'tank', 'tank', 'artillery'],
		army: 34,
		pools: 3,
		renews: true,
		guard: 150, guardLimit: 800,
		firstAttack: 200, wave: 1500, waveGrowth: 300, waveLimit: 3000,
		giveUp: 0.25,
		repairs: true,
		bombers: 2, bombWorth: 300,
		recons: 1, reconPause: 60
	}
}
