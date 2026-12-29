import {joinRoom} from 'https://esm.run/trystero@0.27.0'
import {APP_ID} from './net.js'

// A shared room that only carries the list of public lobbies.
// Hosts of public rooms announce theirs here, everyone on the start page listens
export function openDirectory(onChange) {
	const room = joinRoom({appId: APP_ID}, 'public-lobbies')
	const lobby = room.makeAction('lobby')
	const lobbies = new Map()
	let own = null

	function changed() {
		onChange([...lobbies.values()])
	}

	room.onPeerJoin(({peerId}) => {
		if (own) {
			lobby.send(own, {target: peerId})
		}
	})

	room.onPeerLeave(({peerId}) => {
		if (lobbies.delete(peerId)) {
			changed()
		}
	})

	// The data comes from strangers, so check it before showing it
	lobby.onMessage((data, {peerId}) => {
		if (!/^[A-Z0-9]{1,6}$/.test(data?.code)) {
			return
		}
		lobbies.set(peerId, {
			code: data.code,
			host: String(data.host).slice(0, 16),
			game: String(data.game).slice(0, 24),
			count: Math.max(1, Math.min(99, Math.floor(data.count) || 1))
		})
		changed()
	})

	return {
		announce(info) {
			if (JSON.stringify(info) !== JSON.stringify(own)) {
				own = info
				lobby.send(own)
			}
		},
		close() {
			room.leave()
		}
	}
}
