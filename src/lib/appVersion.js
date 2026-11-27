// package.json is the single version source: the desktop shell, the updater
// and the release workflow's tag check all read it too.
import { version } from '../../package.json'

export const APP_VERSION = version
