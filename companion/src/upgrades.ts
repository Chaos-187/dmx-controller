import type { CompanionStaticUpgradeScript } from '@companion-module/base'
import type { ModuleConfig } from './config.js'

/** Fill missing set_gobo options on imported Stream Deck layouts (pre-1.1.1). */
const upgradeSetGoboActionOptions: CompanionStaticUpgradeScript<ModuleConfig> = (_context, props) => {
	const updatedActions = props.actions.map((action) => {
		if (action.actionId !== 'set_gobo') return action
		const opts = { ...action.options }
		let changed = false
		const ensure = (key: string, value: string | number) => {
			const cur = opts[key]
			const raw = cur && typeof cur === 'object' && 'value' in cur ? cur.value : cur
			if (raw === undefined || raw === null) {
				opts[key] = { isExpression: false, value }
				changed = true
			}
		}
		ensure('gobo_set_id', 0)
		ensure('fixture_type_id', '0')
		ensure('group_id', '')
		ensure('slot_index', 0)
		if (opts.fixture_type_id && typeof opts.fixture_type_id === 'object' && 'value' in opts.fixture_type_id) {
			const v = opts.fixture_type_id.value
			if (typeof v === 'number') {
				opts.fixture_type_id = { isExpression: false, value: String(v) }
				changed = true
			}
		}
		return changed ? { ...action, options: opts } : action
	})
	return {
		updatedConfig: null,
		updatedActions,
		updatedFeedbacks: props.feedbacks,
	}
}

export const UpgradeScripts: CompanionStaticUpgradeScript<ModuleConfig>[] = [upgradeSetGoboActionOptions]