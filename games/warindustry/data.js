// Every balance value lives here, so playtesting never means searching through the code.
// Distances are metres, times are seconds, angles are radians

export const MAP = {cols: 240, rows: 140, cell: 2}
export const HQ_X = 200
export const TERRAIN_SPEED = [1, 0.6, 1.4, 0] // field, forest, road, lake

export const RULES = {
	unitCap: 40,
	closeDetect: 5, // the only way to spot a vehicle in a forest
	revealTime: 3, // firing from a forest gives the position away
	silentMemory: 5, // how long a silent unit keeps answering an attacker
	wreckTime: 20,
	engageExtra: 12, // how far beyond weapon range Attack goes after an enemy
	defendLeash: 12, // how far Defend strays from its post
	deliverRange: 8,
	positionIncome: 1, // materials per second for each finished forward position, needs no power
	startUnits: ['jeep', 'jeep']
}

export const VEHICLES = {
	jeep: {
		name: 'Jeep', cost: 50, time: 8, hp: 60, speed: 10, turn: 4, vision: 26, radius: 1.5,
		weapon: {range: 14, damage: 4, reload: 0.4, aim: 6, vsArmor: 0.25, vsBuilding: 0.1}
	},
	truck: {
		name: 'Supply truck', cost: 30, time: 10, hp: 90, speed: 7, turn: 2.5, vision: 14, radius: 1.7,
		cargo: 100
	},
	tank: {
		name: 'Tank', cost: 140, time: 25, hp: 300, speed: 5, turn: 1.8, vision: 20, radius: 2, armored: true,
		weapon: {range: 18, damage: 45, reload: 2.5, aim: 2, vsBuilding: 0.6}
	},
	artillery: {
		name: 'Artillery', cost: 220, time: 40, hp: 100, speed: 3, turn: 1, vision: 10, radius: 2,
		// fixed: the whole vehicle has to stop and face the target
		weapon: {range: 70, minRange: 12, damage: 120, reload: 8, aim: 1, fixed: true, shell: {speed: 35, scatter: 4, splash: 5, clears: 4}}
	},
	recon: {name: 'Recon plane', cost: 120, time: 30, flight: {speed: 40, vision: 25, time: 12}}
}

export const HQ = {
	name: 'HQ', hp: 3000, vision: 28, radius: 6,
	// Stops jeeps from camping at the exit. Remove this line for an unarmed HQ
	weapon: {range: 20, damage: 6, reload: 0.25, aim: 4, vsArmor: 0.3}
}

export const STRUCTURES = {
	turret: {
		name: 'Turret', cost: 200, time: 30, hp: 400, vision: 28, radius: 3,
		weapon: {range: 24, damage: 25, reload: 1, aim: 3}
	},
	radio: {name: 'Radio station', cost: 300, time: 30, hp: 250, vision: 50, radius: 3},
	depot: {name: 'Vehicle depot', cost: 300, time: 30, hp: 350, vision: 12, radius: 3}
}
// A construction site is weaker and nearly blind until it is finished
export const UNFINISHED = {hp: 0.5, vision: 6}

export const FACTORY = {
	cols: 12, rows: 8, cell: 3,
	materials: 300,
	storage: 500,
	demolishRefund: 0.5,
	queueLimit: 8,
	// Free and finished at once, the player picks the spots
	start: ['generator', 'extractor', 'light']
}

// costStep: how much more each further one costs. Without it, building only extractors first always won
export const MACHINES = {
	generator: {name: 'Power generator', cost: 100, time: 10, w: 2, h: 2, supply: 10},
	extractor: {name: 'Resource extractor', cost: 150, costStep: 75, time: 15, w: 2, h: 2, power: 3, income: 1.5},
	storage: {name: 'Storage facility', cost: 100, time: 10, w: 2, h: 2, storage: 500},
	light: {name: 'Light vehicle factory', cost: 150, time: 15, w: 3, h: 2, power: 3, makes: ['jeep', 'truck']},
	heavy: {name: 'Heavy vehicle factory', cost: 300, time: 25, w: 3, h: 3, power: 6, makes: ['tank', 'artillery']},
	aircraft: {name: 'Aircraft factory', cost: 250, time: 20, w: 4, h: 2, power: 4, makes: ['recon']}
}
