// Run with: node --test games/quoridor/rules.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame, pawnMoves, wallProblem, play, hasPath, blocked} from './rules.js'
import {chooseAction} from './ai.js'

const names = (game, p) => pawnMoves(game, p).map(m => `${m.r},${m.c}`).sort()
const setup = (a, b, walls = []) => Object.assign(createGame(), {pawns: [a, b], walls})

test('start position has three moves', () => {
	assert.deepEqual(names(createGame(), 0), ['7,4', '8,3', '8,5'])
	assert.deepEqual(names(createGame(), 1), ['0,3', '0,5', '1,4'])
})

test('walls block both cells they cover, from both sides', () => {
	for (const c of [3, 4]) {
		assert.ok(blocked([{r: 7, c: 3, o: 'h'}], 8, c, 7, c))
		assert.ok(blocked([{r: 7, c: 3, o: 'h'}], 7, c, 8, c))
	}
	assert.ok(!blocked([{r: 7, c: 3, o: 'h'}], 8, 5, 7, 5))
	assert.ok(blocked([{r: 3, c: 3, o: 'v'}], 4, 3, 4, 4))
	assert.ok(!blocked([{r: 3, c: 3, o: 'v'}], 5, 3, 5, 4))
})

test('straight jump over an adjacent pawn', () => {
	const g = setup({r: 5, c: 4}, {r: 4, c: 4})
	assert.deepEqual(names(g, 0), ['3,4', '5,3', '5,5', '6,4'])
})

test('sideways jump over a pawn', () => {
	assert.ok(names(setup({r: 4, c: 3}, {r: 4, c: 4}), 0).includes('4,5'))
})

test('wall behind the opponent gives diagonal jumps', () => {
	const g = setup({r: 5, c: 4}, {r: 4, c: 4}, [{r: 3, c: 4, o: 'h'}])
	assert.deepEqual(names(g, 0), ['4,3', '4,5', '5,3', '5,5', '6,4'])
})

test('diagonal is closed by a wall beside the opponent', () => {
	const g = setup({r: 5, c: 4}, {r: 4, c: 4}, [{r: 3, c: 4, o: 'h'}, {r: 3, c: 3, o: 'v'}])
	assert.deepEqual(names(g, 0), ['4,5', '5,3', '5,5', '6,4'])
})

test('no jump through a wall between the pawns', () => {
	const g = setup({r: 5, c: 4}, {r: 4, c: 4}, [{r: 4, c: 4, o: 'h'}])
	assert.deepEqual(names(g, 0), ['5,3', '5,5', '6,4'])
})

test('board edge behind the opponent gives diagonal jumps', () => {
	const g = setup({r: 4, c: 1}, {r: 4, c: 0})
	assert.ok(names(g, 0).includes('3,0') && names(g, 0).includes('5,0'))
})

test('walls cannot overlap or cross', () => {
	const g = setup({r: 8, c: 4}, {r: 0, c: 4}, [{r: 3, c: 3, o: 'h'}])
	assert.ok(wallProblem(g, 0, {r: 3, c: 3, o: 'h'}))
	assert.ok(wallProblem(g, 0, {r: 3, c: 3, o: 'v'}))
	assert.ok(wallProblem(g, 0, {r: 3, c: 2, o: 'h'}))
	assert.ok(wallProblem(g, 0, {r: 3, c: 4, o: 'h'}))
	assert.equal(wallProblem(g, 0, {r: 3, c: 5, o: 'h'}), null)
	assert.equal(wallProblem(g, 0, {r: 3, c: 4, o: 'v'}), null)
	assert.equal(wallProblem(g, 0, {r: 4, c: 3, o: 'h'}), null)
})

test('a wall may not close the last path', () => {
	// Four walls close eight columns between rows 3 and 4, leaving column 8
	const walls = [0, 2, 4, 6].map(c => ({r: 3, c, o: 'h'}))
	const g = setup({r: 8, c: 4}, {r: 0, c: 4}, walls)
	assert.ok(hasPath(walls, g.pawns[0], 0))
	// A wall closing the strip above the gap would seal it
	walls.push({r: 2, c: 7, o: 'v'})
	assert.match(wallProblem(g, 0, {r: 1, c: 7, o: 'h'}), /last path/)
})

test('wall counts, bounds and turns are enforced', () => {
	const g = createGame()
	assert.ok(!play(g, 1, {type: 'move', r: 1, c: 4}))
	assert.ok(!play(g, 0, {type: 'move', r: 6, c: 4}))
	assert.ok(!play(g, 0, {type: 'wall', r: 8, c: 0, o: 'h'}))
	assert.ok(!play(g, 0, {type: 'cheat'}))
	assert.ok(play(g, 0, {type: 'wall', r: 0, c: 0, o: 'h'}))
	assert.deepEqual([g.left[0], g.turn, g.history[0].text], [9, 1, 'a8h'])
	g.left[1] = 0
	assert.ok(!play(g, 1, {type: 'wall', r: 5, c: 5, o: 'h'}))
})

test('reaching the far row wins and ends the game', () => {
	const g = setup({r: 1, c: 0}, {r: 5, c: 5})
	assert.ok(play(g, 0, {type: 'move', r: 0, c: 0}))
	assert.equal(g.winner, 0)
	assert.ok(!play(g, 1, {type: 'move', r: 6, c: 5}))
})

test('the computer takes a winning move', () => {
	const g = setup({r: 5, c: 0}, {r: 7, c: 4})
	assert.equal(chooseAction(g, 1).r, 8)
})

test('the computer only makes legal actions and finishes games', () => {
	for (let n = 0; n < 10; n++) {
		const g = createGame(n % 2)
		for (let i = 0; i < 300 && g.winner === null; i++) {
			assert.ok(play(g, g.turn, chooseAction(g, g.turn)))
		}
		assert.notEqual(g.winner, null)
	}
})

test('random games never leave a player without a path', () => {
	for (let n = 0; n < 40; n++) {
		const g = createGame(n % 2)
		for (let i = 0; i < 400 && g.winner === null; i++) {
			const p = g.turn
			const moves = pawnMoves(g, p)
			const wall = {type: 'wall', r: Math.random() * 8 | 0, c: Math.random() * 8 | 0, o: Math.random() < 0.5 ? 'h' : 'v'}
			if (Math.random() < 0.4 && play(g, p, wall)) {
				assert.ok(hasPath(g.walls, g.pawns[0], 0) && hasPath(g.walls, g.pawns[1], 8))
			} else if (moves.length) {
				assert.ok(play(g, p, {type: 'move', ...moves[Math.random() * moves.length | 0]}))
			}
		}
	}
})
