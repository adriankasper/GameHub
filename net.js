import {joinRoom} from 'https://esm.run/trystero@0.27.0'

// Unique to this site, so other Trystero apps don't share your rooms
const APP_ID = 'adrian-game-hub-ddea56ab'

// The room creator is the host: it owns the state, everyone else sends actions to it
export async function connect({code, name, isHost, games, onUpdate, onHostLeft}) {
	const room = joinRoom({appId: APP_ID}, code)
	const hello = room.makeAction('hello')
	const move = room.makeAction('move')
	const sync = room.makeAction('sync')

	let selfId = null
	let hostId = null
	let snapshot = {players: [], gameId: null, state: null}

	function publish() {
		sync.send(snapshot)
		onUpdate(snapshot)
	}

	function applyMove(playerId, data) {
		const game = games[snapshot.gameId]
		if (!game || !snapshot.players.some(p => p.id === playerId)) {
			return
		}
		game.onAction(snapshot.state, playerId, data, snapshot.players)
		publish()
	}

	room.onPeerJoin(({peerId}) => {
		if (isHost) {
			sync.send(snapshot, {target: peerId})
		} else {
			hello.send({name}, {target: peerId})
		}
	})

	room.onPeerLeave(({peerId}) => {
		if (peerId === hostId) {
			onHostLeft()
		} else if (isHost) {
			snapshot.players = snapshot.players.filter(p => p.id !== peerId)
			publish()
		}
	})

	hello.onMessage((data, {peerId}) => {
		if (!isHost || snapshot.players.some(p => p.id === peerId)) {
			return
		}
		snapshot.players.push({id: peerId, name: String(data.name).slice(0, 16)})
		publish()
	})

	move.onMessage((data, {peerId}) => {
		if (isHost) {
			applyMove(peerId, data)
		}
	})

	sync.onMessage((data, {peerId}) => {
		if (isHost || (hostId && peerId !== hostId)) {
			return
		}
		hostId = peerId
		snapshot = data
		onUpdate(snapshot)
	})

	selfId = (await room.getSelf()).peerId
	if (isHost) {
		hostId = selfId
		snapshot.players.unshift({id: selfId, name})
	}
	// Deferred so the caller has the session before the first render
	setTimeout(() => onUpdate(snapshot))

	return {
		selfId,
		isHost,
		startGame(gameId) {
			if (!isHost) {
				return
			}
			snapshot.gameId = gameId
			snapshot.state = games[gameId].createState()
			publish()
		},
		send(data) {
			if (isHost) {
				applyMove(selfId, data)
			} else if (hostId) {
				move.send(data, {target: hostId})
			}
		},
		leave() {
			room.leave()
		}
	}
}
