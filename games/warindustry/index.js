import {createState, onAction, tick} from './sim/index.js'
import {view} from './sim/view.js'
import {mount} from './client/index.js'

export default {
	name: 'War Industry',
	cover: new URL('../covers/warindustry.svg', import.meta.url).href,
	maxPlayers: 2,
	createState,
	tick,
	onAction,
	view,
	mount
}
