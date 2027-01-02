import {joinRoom} from 'https://esm.run/trystero@0.27.0'

// Unique to this site, so other Trystero apps don't share your rooms
export const APP_ID = 'adrian-game-hub-ddea56ab-war-game-first'

// The players who take part in the running game. Everyone else spectates
export function seatedPlayers(snapshot) {
	return snapshot.seats.map(id => snapshot.players.find(p => p.id === id)).filter(Boolean)
}

// The room creator is the host: it owns the state, everyone else sends actions to it
export async function connect({code, name, isHost, games, onUpdate, onHostLeft, onKicked}) {
	const room = joinRoom({appId: APP_ID}, code)
	const hello = room.makeAction('hello')
	const move = room.makeAction('move')
	const sync = room.makeAction('sync')
	const ready = room.makeAction('ready')
	const kick = room.makeAction('kick')
	// Fast player-to-player data, such as positions in real-time games
	const live = room.makeAction('live')
	let liveHandler = () => {}

	let selfId = null
	let hostId = null
	// players is in lobby order, seats are the ids playing the running game
	let snapshot = {players: [], proposal: null, ready: [], seats: [], gameId: null, state: null}

	// Games with a view() function keep secrets: each player only gets what they may know
	function snapshotFor(playerId) {
		const game = games[snapshot.gameId]
		return game?.view ? {...snapshot, state: game.view(snapshot.state, playerId)} : snapshot
	}

	function publish() {
		if (games[snapshot.gameId]?.view) {
			for (const {id} of snapshot.players) {
				if (id !== selfId) {
					sync.send(snapshotFor(id), {target: id})
				}
			}
		} else {
			sync.send(snapshot)
		}
		onUpdate(snapshotFor(selfId))
	}

	function start(gameId) {
		snapshot.seats = snapshot.players.slice(0, games[gameId].maxPlayers ?? Infinity).map(p => p.id)
		snapshot.gameId = gameId
		snapshot.state = games[gameId].createState(snapshot.seats)
		snapshot.proposal = null
		snapshot.ready = []
	}

	// The game starts once everyone in the room is ready
	function publishAndCheckReady() {
		if (snapshot.proposal && snapshot.players.every(p => snapshot.ready.includes(p.id))) {
			start(snapshot.proposal)
		}
		publish()
	}

	function setReady(playerId, value) {
		if (!snapshot.proposal || !snapshot.players.some(p => p.id === playerId)) {
			return
		}
		snapshot.ready = snapshot.ready.filter(id => id !== playerId)
		if (value) {
			snapshot.ready.push(playerId)
		}
		publishAndCheckReady()
	}

	function remove(playerId) {
		snapshot.players = snapshot.players.filter(p => p.id !== playerId)
		snapshot.ready = snapshot.ready.filter(id => id !== playerId)
		snapshot.seats = snapshot.seats.filter(id => id !== playerId)
		publishAndCheckReady()
	}

	function applyMove(playerId, data) {
		const game = games[snapshot.gameId]
		if (!game || !snapshot.seats.includes(playerId)) {
			return
		}
		game.onAction(snapshot.state, playerId, data, seatedPlayers(snapshot))
		publish()
	}

	room.onPeerJoin(({peerId}) => {
		if (!isHost) {
			hello.send({name}, {target: peerId})
		} else {
			sync.send(snapshotFor(peerId), {target: peerId})
		}
	})

	room.onPeerLeave(({peerId}) => {
		if (peerId === hostId) {
			onHostLeft()
		} else if (isHost) {
			remove(peerId)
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

	ready.onMessage((data, {peerId}) => {
		// Ignore a late click meant for an earlier proposal
		if (isHost && data.gameId === snapshot.proposal) {
			setReady(peerId, !!data.value)
		}
	})

	kick.onMessage((data, {peerId}) => {
		if (!isHost && peerId === hostId) {
			onKicked()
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

	live.onMessage((data, {peerId}) => liveHandler(data, peerId))

	// Games with a tick() function are simulated on the host
	let last = Date.now()
	const timer = setInterval(() => {
		const now = Date.now()
		// Browsers slow timers in hidden tabs, so catch up in small steps
		let elapsed = Math.min(5, (now - last) / 1000)
		last = now
		const game = games[snapshot.gameId]
		if (!isHost || !game?.tick) {
			return
		}
		while (elapsed > 0) {
			game.tick(snapshot.state, Math.min(0.1, elapsed), seatedPlayers(snapshot))
			elapsed -= 0.1
		}
		publish()
	}, 100)

	selfId = (await room.getSelf()).peerId
	if (isHost) {
		hostId = selfId
		snapshot.players.unshift({id: selfId, name})
	}
	// Deferred so the caller has the session before the first render
	setTimeout(() => onUpdate(snapshotFor(selfId)))

	return {
		selfId,
		isHost,
		propose(gameId) {
			if (isHost && games[gameId] && !snapshot.gameId) {
				snapshot.proposal = gameId
				snapshot.ready = []
				publish()
			}
		},
		cancel() {
			if (isHost) {
				snapshot.proposal = null
				snapshot.ready = []
				publish()
			}
		},
		setReady(value) {
			if (isHost) {
				setReady(selfId, value)
			} else if (hostId) {
				ready.send({gameId: snapshot.proposal, value}, {target: hostId})
			}
		},
		endGame() {
			if (isHost) {
				snapshot.gameId = null
				snapshot.state = null
				snapshot.seats = []
				publish()
			}
		},
		// Moves a player up (-1) or down (1) in the order
		reorder(playerId, step) {
			const list = snapshot.players
			const from = list.findIndex(p => p.id === playerId)
			const to = from + step
			if (isHost && from >= 0 && to >= 0 && to < list.length) {
				[list[from], list[to]] = [list[to], list[from]]
				publish()
			}
		},
		kick(playerId) {
			if (isHost && playerId !== selfId) {
				kick.send(true, {target: playerId})
				remove(playerId)
			}
		},
		send(data) {
			if (isHost) {
				applyMove(selfId, data)
			} else if (hostId) {
				move.send(data, {target: hostId})
			}
		},
		broadcast(data) {
			live.send(data)
		},
		onBroadcast(handler) {
			liveHandler = handler
		},
		leave() {
			clearInterval(timer)
			room.leave()
		}
	}
}
