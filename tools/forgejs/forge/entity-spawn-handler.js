'use strict';
class EntitySpawnHandler {
  constructor(host) { this.host = host; }
  channelRead(context, message) {
    if (!this.host.isSpawnMessage(message)) return false;
    const thread = this.host.getWorldThread(context.netHandler);
    const run = () => {
      try { this.spawnEntity(message); }
      finally { message.dataStream?.release?.(); }
    };
    if (thread.isCallingFromMinecraftThread()) run();
    else thread.addScheduledTask(run);
    return true;
  }
  spawnEntity(msg) {
    const { host } = this, world = host.getWorldClient();
    const mod = host.getModContainer(msg.modId);
    const registration = mod == null ? null : host.lookupModSpawn(mod, msg.modEntityTypeId);
    if (!registration) throw new Error(`Unregistered mod entity ${msg.modId}:${msg.modEntityTypeId}`);
    let entity;
    if (registration.hasCustomSpawning()) entity = registration.doCustomSpawning(msg);
    else {
      entity = registration.newInstance(world);
      const offset = msg.entityId - entity.getEntityId();
      entity.setEntityId(msg.entityId); entity.setUniqueId(msg.entityUUID);
      entity.setLocationAndAngles(msg.rawX, msg.rawY, msg.rawZ, msg.scaledYaw, msg.scaledPitch);
      if (host.isLiving(entity)) host.setHeadYaw(entity, msg.scaledHeadYaw);
      for (const part of entity.getParts() ?? []) part.setEntityId(part.getEntityId() + offset);
    }
    host.updateServerPosition(entity, msg.rawX, msg.rawY, msg.rawZ);
    if (host.isThrowable(entity)) {
      const player = host.getClientPlayerEntity();
      entity.setThrower(player?.getEntityId() === msg.throwerId ? player : world.getEntityByID(msg.throwerId));
    }
    if (msg.dataWatcherList != null) entity.getDataManager().setEntryValues(msg.dataWatcherList);
    if (msg.throwerId > 0) entity.setVelocity(msg.speedScaledX, msg.speedScaledY, msg.speedScaledZ);
    if (host.hasAdditionalSpawnData(entity)) entity.readSpawnData(msg.dataStream);
    world.addEntityToWorld(msg.entityId, entity);
    return entity;
  }
}
module.exports = { EntitySpawnHandler };
