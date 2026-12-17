'use strict';
const OWNER = 'net.minecraftforge.common.util.ITeleporter';
const PLACE = '(Lnet/minecraft/world/World;Lnet/minecraft/entity/Entity;F)V';

class HostedTeleporter {
  constructor(place) {
    if (typeof place !== 'function') throw new TypeError('A teleporter needs an entity placement callback');
    this.$javaClass = OWNER;
    this.place = place;
  }
  isVanilla() { return false; }
  placeEntity(world, entity, yaw) { this.place(world, entity, Math.fround(yaw)); }
}
module.exports = { OWNER, PLACE, HostedTeleporter };
