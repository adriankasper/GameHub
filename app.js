import {connect, seatedPlayers} from './net.js'
import {openDirectory} from './directory.js'
import tictactoe from './games/tictactoe.js'
import clickrace from './games/clickrace.js'
import airport from './games/airport/index.js'
import quoridor from './games/quoridor/index.js'
import warindustry from './games/warindustry/index.js'

// Add new games here
const games = {tictactoe, clickrace, airport, quoridor, warindustry}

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
		},
		onKicked: () => {
			alert('The host removed you from the room')
			location.reload()
		}
	})
}

function button(text, onclick, className) {
	const node = document.createElement('button')
	node.textContent = text
	node.onclick = onclick
	node.className = className ?? ''
	return node
}

function limitText(game) {
	return game.maxPlayers ? `${game.maxPlayers} players` : 'Any number of players'
}

function playerRow(player, index, snapshot) {
	const li = document.createElement('li')
	const name = document.createElement('span')
	name.textContent = `${index + 1}. ${player.name}${player.id === session.selfId ? ' (you)' : ''}`
	li.append(name)

	const tag = document.createElement('small')
	const limit = games[snapshot.gameId ?? snapshot.proposal]?.maxPlayers
	if (snapshot.gameId) {
		tag.textContent = snapshot.seats.includes(player.id) ? 'Playing' : 'Spectating'
	} else if (snapshot.proposal) {
		const seat = limit && index >= limit ? 'Spectator' : 'Player'
		tag.textContent = `${seat} · ${snapshot.ready.includes(player.id) ? '✔ Ready' : 'Not ready'}`
	}
	li.append(tag)

	if (session.isHost) {
		const up = button('▲', () => session.reorder(player.id, -1))
		const down = button('▼', () => session.reorder(player.id, 1))
		up.disabled = index === 0
		down.disabled = index === snapshot.players.length - 1
		up.title = 'Move up'
		down.title = 'Move down'
		li.append(up, down)
		if (player.id !== session.selfId) {
			li.append(button('Kick', () => session.kick(player.id), 'danger'))
		}
	}
	return li
}

function gameCard(id, game, snapshot) {
	const card = document.createElement('article')
	card.className = id === snapshot.proposal ? 'game-card proposed' : 'game-card'

	const image = document.createElement('img')
	image.src = game.cover
	image.alt = ''
	const title = document.createElement('b')
	title.textContent = game.name
	const details = document.createElement('small')
	details.textContent = limitText(game)
	card.append(image, title, details)

	if (session.isHost) {
		card.append(button(id === snapshot.proposal ? 'Proposed' : 'Propose', () => session.propose(id), id === snapshot.proposal ? 'primary' : ''))
	}
	return card
}

function proposalBanner(snapshot) {
	const game = games[snapshot.proposal]
	const isReady = snapshot.ready.includes(session.selfId)
	const text = document.createElement('p')
	text.textContent = `The host proposes ${game.name} · ${snapshot.ready.length}/${snapshot.players.length} ready`
	const items = [text, button(isReady ? 'Not ready' : 'Ready', () => session.setReady(!isReady), isReady ? '' : 'primary')]
	if (session.isHost) {
		items.push(button('Cancel', () => session.cancel()))
	}
	return items
}

// The lobby is only rebuilt when it changed, so buttons stay clickable
let drawnLobby = ''

function render(snapshot) {
	if (!session) {
		return
	}
	const {players, proposal, ready, seats, gameId, state} = snapshot
	const game = games[gameId]
	const seated = seatedPlayers(snapshot)
	const spectators = players.filter(p => !seats.includes(p.id))

	if (listing && players.length) {
		directory.announce({...listing, game: game?.name ?? 'In lobby', count: players.length})
	}

	const lobbyKey = JSON.stringify([players, proposal, ready, seats, gameId])
	if (lobbyKey !== drawnLobby) {
		drawnLobby = lobbyKey
		$('status').textContent = !players.length ? 'Looking for the host...' :
			game && !seats.includes(session.selfId) ? 'You are spectating' : ''
		$('players').replaceChildren(...players.map((p, i) => playerRow(p, i, snapshot)))
		$('proposal').hidden = !proposal
		$('proposal').replaceChildren(...(games[proposal] ? proposalBanner(snapshot) : []))
		$('picker').hidden = !!gameId || !players.length
		$('menu').replaceChildren(...Object.entries(games).map(([id, g]) => gameCard(id, g, snapshot)))
		$('end').hidden = !gameId || !session.isHost
	}

	if (running && running.gameId !== gameId) {
		running.destroy()
		running = null
	}
	if (game?.mount) {
		if (running) {
			running.update(state, seated, spectators)
			return
		}
		$('game').replaceChildren()
		running = game.mount($('game'), {
			state,
			players: seated,
			spectators,
			selfId: session.selfId,
			send: data => session.send(data),
			broadcast: data => session.broadcast(data),
			onBroadcast: handler => session.onBroadcast(handler),
			endGame: session.isHost ? () => session.endGame() : null,
			leave: () => $('leave').click()
		})
		running.gameId = gameId
		window.game = running.debug
		return
	}

	$('game').replaceChildren()
	if (game) {
		game.render($('game'), state, {
			players: seated,
			selfId: session.selfId,
			send: data => session.send(data)
		})
	}
}

$('end').onclick = () => session.endGame()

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
