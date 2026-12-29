import {connect} from './net.js'
import tictactoe from './games/tictactoe.js'
import clickrace from './games/clickrace.js'
import airport from './games/airport/index.js'

// Add new games here
const games = {tictactoe, clickrace, airport}

const $ = id => document.getElementById(id)
let session = null
// Set for games that draw themselves once and then receive updates, instead of being redrawn
let running = null

async function enter(code, isHost) {
	const name = $('name').value.trim() || 'Player'
	$('lobby').hidden = true
	$('room').hidden = false
	$('roomCode').textContent = code

	session = await connect({
		code,
		name,
		isHost,
		games,
		onUpdate: render,
		onHostLeft: () => {
			alert('The host left the room')
			location.reload()
		}
	})
}

function render(snapshot) {
	if (!session) {
		return
	}
	const {players, gameId, state} = snapshot

	$('status').textContent = players.length ? '' : 'Looking for the host...'
	$('players').replaceChildren(...players.map(p => {
		const li = document.createElement('li')
		li.textContent = p.id === session.selfId ? `${p.name} (you)` : p.name
		return li
	}))

	$('menu').replaceChildren(...Object.entries(games).map(([id, game]) => {
		const button = document.createElement('button')
		button.textContent = game.name
		button.disabled = !session.isHost
		button.onclick = () => session.startGame(id)
		return button
	}))

	if (running && running.gameId !== gameId) {
		running.destroy()
		running = null
	}
	if (games[gameId]?.mount) {
		if (running) {
			running.update(state, players)
			return
		}
		$('game').replaceChildren()
		running = games[gameId].mount($('game'), {
			state,
			players,
			selfId: session.selfId,
			send: data => session.send(data),
			broadcast: data => session.broadcast(data),
			onBroadcast: handler => session.onBroadcast(handler),
			leave: () => $('leave').click()
		})
		running.gameId = gameId
		window.game = running.debug
		return
	}

	$('game').replaceChildren()
	if (games[gameId]) {
		games[gameId].render($('game'), state, {
			players,
			selfId: session.selfId,
			send: data => session.send(data)
		})
	}
}

$('create').onclick = () => {
	const code = Math.random().toString(36).slice(2, 8).toUpperCase()
	enter(code, true)
}

$('join').onclick = () => {
	const code = $('code').value.trim().toUpperCase()
	if (code) {
		enter(code, false)
	}
}

$('leave').onclick = () => {
	session?.leave()
	location.reload()
}
