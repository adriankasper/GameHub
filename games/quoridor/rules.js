// Classic Quoridor rules. No rendering or networking here
// Cells are {r, c} on a 9x9 board. Row 0 is the far side, where player 0 is heading
// A wall {r, c, o} sits on the crossing below-right of cell (r, c), with r and c from 0 to 7:
// 'h' blocks moving between rows r and r+1, 'v' between columns c and c+1, both for two cells

export const SIZE = 9
export const WALLS_EACH = 10
export const GOALS = [0, 8]
const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]]

export function createGame(starter = 0) {
	return {
		pawns: [{r: 8, c: 4}, {r: 0, c: 4}],
		walls: [],
		left: [WALLS_EACH, WALLS_EACH],
		turn: starter,
		winner: null,
		history: []
	}
}

const inside = (r, c) => r >= 0 && r < SIZE && c >= 0 && c < SIZE
const hasWall = (walls, r, c, o) => walls.some(w => w.r === r && w.c === c && w.o === o)

// Is the edge between two neighbouring cells closed by a wall?
export function blocked(walls, r, c, nr, nc) {
	if (r !== nr) {
		const row = Math.min(r, nr)
		return hasWall(walls, row, c, 'h') || hasWall(walls, row, c - 1, 'h')
	}
	const col = Math.min(c, nc)
	return hasWall(walls, r, col, 'v') || hasWall(walls, r - 1, col, 'v')
}

const open = (walls, r, c, nr, nc) => inside(nr, nc) && !blocked(walls, r, c, nr, nc)

export function pawnMoves(game, player) {
	const {r, c} = game.pawns[player]
	const other = game.pawns[1 - player]
	const moves = []
	for (const [dr, dc] of DIRS) {
		const nr = r + dr
		const nc = c + dc
		if (!open(game.walls, r, c, nr, nc)) {
			continue
		}
		if (nr !== other.r || nc !== other.c) {
			moves.push({r: nr, c: nc})
		} else if (open(game.walls, nr, nc, nr + dr, nc + dc)) {
			moves.push({r: nr + dr, c: nc + dc})
		} else {
			// The straight jump is closed by a wall or the board edge, so step around diagonally
			for (const [sr, sc] of dr ? [[0, -1], [0, 1]] : [[-1, 0], [1, 0]]) {
				if (open(game.walls, nr, nc, nr + sr, nc + sc)) {
					moves.push({r: nr + sr, c: nc + sc})
				}
			}
		}
	}
	return moves
}

// Breadth first search: steps from here to the goal row, or Infinity. Pawns don't count as obstacles
export function distance(walls, from, goal) {
	const seen = new Set([from.r * SIZE + from.c])
	const queue = [{r: from.r, c: from.c, steps: 0}]
	for (let i = 0; i < queue.length; i++) {
		const {r, c, steps} = queue[i]
		if (r === goal) {
			return steps
		}
		for (const [dr, dc] of DIRS) {
			const nr = r + dr
			const nc = c + dc
			const key = nr * SIZE + nc
			if (open(walls, r, c, nr, nc) && !seen.has(key)) {
				seen.add(key)
				queue.push({r: nr, c: nc, steps: steps + 1})
			}
		}
	}
	return Infinity
}

export const hasPath = (walls, from, goal) => distance(walls, from, goal) < Infinity

// Returns why a wall can't go here, or null if it can
export function wallProblem(game, player, wall) {
	const {r, c, o} = wall ?? {}
	if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || r > 7 || c < 0 || c > 7 || (o !== 'h' && o !== 'v')) {
		return 'Outside the board'
	}
	if (game.left[player] <= 0) {
		return 'No walls left'
	}
	const along = o === 'h' ? [0, 1] : [1, 0]
	if (game.walls.some(w => w.r === r && w.c === c)) {
		return 'Crosses or overlaps a wall'
	}
	if ([-1, 1].some(step => hasWall(game.walls, r + step * along[0], c + step * along[1], o))) {
		return 'Overlaps a wall'
	}
	const walls = [...game.walls, {r, c, o}]
	if (!game.pawns.every((pawn, i) => hasPath(walls, pawn, GOALS[i]))) {
		return 'Would block the last path to a goal'
	}
	return null
}

// Standard notation: columns a-i, rows 1-9 counted from player 0's side
export const cellName = (r, c) => 'abcdefghi'[c] + (SIZE - r)
export const wallName = w => 'abcdefgh'[w.c] + (8 - w.r) + w.o

function canAct(game, player) {
	if (pawnMoves(game, player).length) {
		return true
	}
	for (let r = 0; r < 8; r++) {
		for (let c = 0; c < 8; c++) {
			if (!wallProblem(game, player, {r, c, o: 'h'}) || !wallProblem(game, player, {r, c, o: 'v'})) {
				return true
			}
		}
	}
	return false
}

// Applies a move or wall for a player. Returns false and changes nothing if it isn't legal
export function play(game, player, action) {
	if (game.winner !== null || player !== game.turn) {
		return false
	}
	let text
	if (action.type === 'move') {
		if (!pawnMoves(game, player).some(m => m.r === action.r && m.c === action.c)) {
			return false
		}
		game.pawns[player] = {r: action.r, c: action.c}
		text = cellName(action.r, action.c)
		if (action.r === GOALS[player]) {
			game.winner = player
		}
	} else if (action.type === 'wall') {
		if (wallProblem(game, player, action)) {
			return false
		}
		const wall = {r: action.r, c: action.c, o: action.o, by: player}
		game.walls.push(wall)
		game.left[player]--
		text = wallName(wall)
	} else {
		return false
	}
	game.history.push({player, text})
	// In the rare case the next player is completely boxed in, they miss their turn
	if (game.winner === null && canAct(game, 1 - player)) {
		game.turn = 1 - player
	}
	return true
}
