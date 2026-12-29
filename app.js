import {connect} from './net.js'
import {openDirectory} from './directory.js'
import tictactoe from './games/tictactoe.js'
import clickrace from './games/clickrace.js'
import airport from './games/airport/index.js'

// Add new games here
const games = {tictactoe, clickrace, airport}

const $ = id => document.getElementById(id)

// Remember the nickname. Storage can be blocked by browser settings, so failures are ignored
try {
	$('name').value = localStorage.getItem('nickname') ?? ''
} catch {}
$('name').oninput = () => {
	try {
		localStorage.setItem('nickname', $('name').value.trim())
	} catch {}
}
let session = null
// Set only for the host of a public room
let listing = null
// Set for games that draw themselves once and then receive updates, instead of being redrawn
let running = null

function showLobbies(lobbies) {
	const items = lobbies.map(lobby => {
		const li = document.createElement('li')
		const text = document.createElement('span')
		const title = document.createElement('b')
		const details = document.createElement('small')
		const people = lobby.count === 1 ? 'person' : 'people'
		title.textContent = `${lobby.host}'s room`
		details.textContent = `${lobby.game} · ${lobby.count} ${people}`
		text.append(title, details)
		const button = document.createElement('button')
		button.textContent = 'Join'
		button.onclick = () => enter(lobby.code, false)
		li.append(text, button)
		return li
	})
	if (!items.length) {
		const li = document.createElement('li')
		li.className = 'empty'
		li.textContent = 'No public lobbies right now'
		items.push(li)
	}
	$('lobbies').replaceChildren(...items)
}

const directory = openDirectory(lobbies => showLobbies(lobbies))
showLobbies([])

async function enter(code, isHost, isPublic) {
	const name = $('name').value.trim() || 'Player'
	$('lobby').hidden = true
	$('room').hidden = false
	$('roomCode').textContent = code

	if (isHost && isPublic) {
		listing = {code, host: name}
	} else {
		directory.close()
	}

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

	if (listing && players.length) {
		directory.announce({...listing, game: games[gameId]?.name ?? 'In lobby', count: players.length})
	}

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
		button.className = id === gameId ? 'active' : ''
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
	enter(code, true, $('public').checked)
}

$('join').onclick = () => {
	const code = $('code').value.trim().toUpperCase()
	if (code) {
		enter(code, false)
	}
}

$('code').onkeydown = e => {
	if (e.key === 'Enter') {
		$('join').click()
	}
}

$('leave').onclick = () => {
	session?.leave()
	// Guests already left the directory when they joined a room
	if (listing) {
		directory.close()
	}
	location.reload()
}
