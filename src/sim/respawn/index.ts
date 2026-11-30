// The player's death and respawn (mw-e01.8): the death beat, the respawn-rule resolver, the
// player.died / player.respawned events and waking with the world kept (mw-e42.5).
export {
  announceRespawn,
  deathBeatProgress,
  deathBeatTicks,
  DEFAULT_DEATH_BEAT_SECONDS,
  installPlayerDeath,
  isPlayerDead,
  PlayerDeath,
  playerDeathBeatEnded,
  playerDied,
  playerRespawned,
  type PlayerDeathBeatEnded,
  type PlayerDeathOptions,
  type PlayerDeathState,
  type PlayerDied,
  type PlayerRespawned,
} from './death';
export {
  FALLBACK_RESPAWN,
  isWakeMode,
  RESPAWN_MODES,
  RespawnRules,
  type RespawnContext,
  type RespawnDestination,
  type RespawnFact,
  type RespawnMode,
  type RespawnResolution,
  type RespawnRule,
} from './rules';
export {
  FULL_WAKE,
  PLAYER_DEATHS_FACT,
  wakePlayer,
  type WakeOptions,
  type WakeRestores,
} from './wake';
