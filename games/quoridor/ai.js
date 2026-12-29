// The computer opponent: walks its shortest path, and places a wall when that slows the other player more
import {GOALS, distance, pawnMoves, wallProblem} from './rules.js'

function bestMove(game, player) {
	let best = null
	for (const move of pawnMoves(game, player)) {
		// The small random part breaks ties, so it doesn't play the same game every time
		const score = distance(game.walls, move, GOALS[player]) + Math.random() * 0.5
		if (!best || score < best.score) {
			best = {score, action: {type: 'move', ...move}}
		}
	}
	return best?.action
}

function bestWall(game, player) {
	const other = 1 - player
	const mine = distance(game.walls, game.pawns[player], GOALS[player])
	const theirs = distance(game.walls, game.pawns[other], GOALS[other])
	let best = null
	for (let r = 0; r < 8; r++) {
		for (let c = 0; c < 8; c++) {
			for (const o of ['h', 'v']) {
				if (wallProblem(game, player, {r, c, o})) {
					continue
				}
				const walls = [...game.walls, {r, c, o}]
				const slowsThem = distance(walls, game.pawns[other], GOALS[other]) - theirs
				const slowsMe = distance(walls, game.pawns[player], GOALS[player]) - mine
				const gain = slowsThem - slowsMe
				const score = gain + Math.random() * 0.5
				if (slowsThem > 0 && (!best || score > best.score)) {
					best = {score, gain, action: {type: 'wall', r, c, o}}
				}
			}
		}
	}
	// Worth a turn if the other player is ahead, about to win, or the wall is very good
	const urgent = theirs <= 2 && best?.gain >= 1
	const useful = best?.gain >= 2 && (theirs <= mine || best.gain >= 4)
	return urgent || useful ? best.action : null
}

export function chooseAction(game, player) {
	const winning = pawnMoves(game, player).find(m => m.r === GOALS[player])
	if (winning) {
		return {type: 'move', ...winning}
	}
	return bestWall(game, player) ?? bestMove(game, player) ?? null
}
