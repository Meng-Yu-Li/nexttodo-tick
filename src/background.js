import { runBackground } from './common.js'
import { handleCard, publish } from './widget.js'

runBackground(() => publish(), handleCard)
