/* ForgeJS epilogue — runs *inside* the client's own compiled script.
 *
 * The 1.12.2 page does not ship its classes as text in the HTML: it keeps them
 * in a text/plain script payload (id eagler-js-0), decompresses them with
 * eaglerDecode and evaluates the result with eaglerRunJS. So there is nothing
 * in the document to text-replace: an injected script element at the end of the
 * body runs in global scope and cannot see nmc_Minecraft, jl_String or any other
 * class, which is why injecting one and hoping is exactly the "nothing changed"
 * result.
 *
 * The launcher therefore splices this file into the decoded text, just before
 * the IIFE closes, and everything below is in the classes' own scope.
 *
 * What it installs: a Forge-shaped "Mods" button in the pause menu, placed in
 * the row Forge frees for "Open to LAN" — the only row this client leaves empty
 * — with a collision check so it never lands on "Invite". Clicking it is the
 * proof that code inside the client is running: the label changes and the
 * console records the click.
 *
 * This text is carried inside an HTML element and spliced into a function
 * body, so it stays plain: no template literals, no closing script tags.
 */
(function () {
  'use strict';
  /* batch15 registrations sit at the top: the integrated-server worker
   * has no window, so anything window-dependent below may throw and skip
   * the rest of the epilogue — the prototype wiring must run regardless. */
  try {
  /* batch15: WorldProvider delegation family — register the moved *Body
   * methods and the provider defaults so virtual calls resolve after
   * $rt_metadata has built the prototypes. */
  if (typeof nmw_World_getBiomeForCoordsBody === 'function') nmw_World.prototype.$getBiomeForCoordsBody = $rt_wrapFunction1(nmw_World_getBiomeForCoordsBody);
  if (typeof nmw_World_getSunBrightnessBody === 'function') nmw_World.prototype.$getSunBrightnessBody = $rt_wrapFunction1(nmw_World_getSunBrightnessBody);
  if (typeof nmw_World_getSkyColorBody === 'function') nmw_World.prototype.$getSkyColorBody = $rt_wrapFunction2(nmw_World_getSkyColorBody);
  if (typeof nmw_World_getCurrentMoonPhaseFactorBody === 'function') nmw_World.prototype.$getCurrentMoonPhaseFactorBody = $rt_wrapFunction0(nmw_World_getCurrentMoonPhaseFactorBody);
  if (typeof nmw_World_getStarBrightnessBody === 'function') nmw_World.prototype.$getStarBrightnessBody = $rt_wrapFunction1(nmw_World_getStarBrightnessBody);
  if (typeof nmw_World_calculateInitialWeatherBody === 'function') nmw_World.prototype.$calculateInitialWeatherBody = $rt_wrapFunction0(nmw_World_calculateInitialWeatherBody);
  if (typeof nmw_World_updateWeatherBody === 'function') nmw_World.prototype.$updateWeatherBody = $rt_wrapFunction0(nmw_World_updateWeatherBody);
  if (typeof nmw_World_canBlockFreezeBody === 'function') nmw_World.prototype.$canBlockFreezeBody = $rt_wrapFunction2(nmw_World_canBlockFreezeBody);
  if (typeof nmw_World_canSnowAtBody === 'function') nmw_World.prototype.$canSnowAtBody = $rt_wrapFunction2(nmw_World_canSnowAtBody);
  if (typeof nmw_World_getSunBrightnessFactor === 'function') nmw_World.prototype.$getSunBrightnessFactor = $rt_wrapFunction1(nmw_World_getSunBrightnessFactor);
  if (typeof nmw_WorldProvider_isDaytime === 'function') nmw_WorldProvider.prototype.$isDaytime = $rt_wrapFunction0(nmw_WorldProvider_isDaytime);
  if (typeof nmw_WorldProvider_getSeed === 'function') nmw_WorldProvider.prototype.$getSeed = $rt_wrapFunction0(nmw_WorldProvider_getSeed);
  if (typeof nmw_WorldProvider_getWorldTime === 'function') nmw_WorldProvider.prototype.$getWorldTime = $rt_wrapFunction0(nmw_WorldProvider_getWorldTime);
  if (typeof nmw_WorldProvider_setWorldTime === 'function') nmw_WorldProvider.prototype.$setWorldTime = $rt_wrapFunction1(nmw_WorldProvider_setWorldTime);
  if (typeof nmw_WorldProvider_setSpawnPoint === 'function') nmw_WorldProvider.prototype.$setSpawnPoint = $rt_wrapFunction1(nmw_WorldProvider_setSpawnPoint);
  if (typeof nmw_WorldProvider_setAllowedSpawnTypes === 'function') nmw_WorldProvider.prototype.$setAllowedSpawnTypes = $rt_wrapFunction2(nmw_WorldProvider_setAllowedSpawnTypes);
  if (typeof nmw_WorldProvider_getActualHeight === 'function') nmw_WorldProvider.prototype.$getActualHeight = $rt_wrapFunction0(nmw_WorldProvider_getActualHeight);
  if (typeof nmw_WorldProvider_getHorizon === 'function') nmw_WorldProvider.prototype.$getHorizon = $rt_wrapFunction0(nmw_WorldProvider_getHorizon);
  if (typeof nmw_WorldProvider_getSpawnPoint === 'function') nmw_WorldProvider.prototype.$getSpawnPoint = $rt_wrapFunction0(nmw_WorldProvider_getSpawnPoint);
  if (typeof nmw_WorldProvider_calculateInitialWeather === 'function') nmw_WorldProvider.prototype.$calculateInitialWeather = $rt_wrapFunction0(nmw_WorldProvider_calculateInitialWeather);
  if (typeof nmw_WorldProvider_getCurrentMoonPhaseFactor === 'function') nmw_WorldProvider.prototype.$getCurrentMoonPhaseFactor = $rt_wrapFunction0(nmw_WorldProvider_getCurrentMoonPhaseFactor);
  if (typeof nmw_WorldProvider_getBiomeForCoords === 'function') nmw_WorldProvider.prototype.$getBiomeForCoords = $rt_wrapFunction1(nmw_WorldProvider_getBiomeForCoords);
  if (typeof nmw_WorldProvider_getSunBrightnessFactor === 'function') nmw_WorldProvider.prototype.$getSunBrightnessFactor = $rt_wrapFunction1(nmw_WorldProvider_getSunBrightnessFactor);
  if (typeof nmw_WorldProvider_getSunBrightness === 'function') nmw_WorldProvider.prototype.$getSunBrightness = $rt_wrapFunction1(nmw_WorldProvider_getSunBrightness);
  if (typeof nmw_WorldProvider_getSkyColor === 'function') nmw_WorldProvider.prototype.$getSkyColor = $rt_wrapFunction2(nmw_WorldProvider_getSkyColor);
  if (typeof nmw_WorldProvider_getStarBrightness === 'function') nmw_WorldProvider.prototype.$getStarBrightness = $rt_wrapFunction1(nmw_WorldProvider_getStarBrightness);
  if (typeof nmw_WorldProvider_canBlockFreeze === 'function') nmw_WorldProvider.prototype.$canBlockFreeze = $rt_wrapFunction2(nmw_WorldProvider_canBlockFreeze);
  if (typeof nmw_WorldProvider_canSnowAt === 'function') nmw_WorldProvider.prototype.$canSnowAt = $rt_wrapFunction2(nmw_WorldProvider_canSnowAt);
  if (typeof nmw_WorldProvider_updateWeather === 'function') nmw_WorldProvider.prototype.$updateWeather = $rt_wrapFunction0(nmw_WorldProvider_updateWeather);
  if (typeof nmw_WorldProvider_isBlockHighHumidity === 'function') nmw_WorldProvider.prototype.$isBlockHighHumidity = $rt_wrapFunction1(nmw_WorldProvider_isBlockHighHumidity);
  if (typeof nmw_World_getWorldTime === 'function') nmw_World.prototype.$getWorldTime = $rt_wrapFunction0(nmw_World_getWorldTime);
  } catch (e15) { if (typeof console !== 'undefined') console.warn('[forgejs] batch15 registrations', e15); }

  // Compiled calls may suspend and reenter; only emit START on entry and END
  // once vanilla finishes. Observers themselves must not suspend.
  function lifecycle(original, before, after) {
    var marker = {};
    return function () {
      var state, thread = $rt_nativeThread();
      if ($rt_resuming()) {
        // Client hooks can be installed while vanilla is already suspended.
        // Only consume a frame this particular wrapper put on the stack.
        var frame = thread.stack[thread.stack.length - 1];
        if (!frame || frame.marker !== marker) return original.apply(this, arguments);
        state = thread.pop().state;
      } else state = before && before.apply(null, arguments);
      var result = original.apply(this, arguments);
      if ($rt_suspending()) $rt_nativeThread().push({ marker: marker, state: state });
      else if (after) after(state, arguments, result);
      return result;
    };
  }

  // TeaVM's virtual slots capture the original function object when metadata
  // is initialized. Updating its named binding alone only reaches direct calls.
  function bindVirtual(cls, slot, method) {
    if (typeof cls !== 'function' || typeof cls.prototype[slot] !== 'function') return;
    cls.prototype[slot] = function () {
      return method.apply(null, [this].concat(Array.prototype.slice.call(arguments)));
    };
  }

  function modPayloadChannel(channel) {
    return !!channel && channel.length <= 20 && !channel.startsWith('MC|') &&
      !['REGISTER', 'UNREGISTER', 'FML', 'FML|HS', 'FML|MP'].includes(channel);
  }

  // Read a mod packet without advancing the vanilla reader index. The buffer
  // copy itself is a resumable native call, so preserve its arguments on yield.
  function customPayloadHook(original, getName, getBuffer, accepts, receive, report, limit, flush, channelFilter) {
    var marker = {};
    return function (handler, packet) {
      var state, thread = $rt_nativeThread();
      if ($rt_resuming()) {
        var top = thread.stack[thread.stack.length - 1];
        if (!top || top.marker !== marker) return original.apply(this, arguments);
        state = thread.pop();
      } else {
        var channel = packet && $rt_ustr(getName(packet));
        if (!(channelFilter || modPayloadChannel)(channel) || !accepts(channel, handler)) return original.apply(this, arguments);
        var buf = getBuffer(packet), length = buf ? nmn_PacketBuffer_readableBytes(buf) : -1;
        if (length < 0 || length > limit) return original.apply(this, arguments);
        state = { marker: marker, handler: handler, packet: packet, channel: channel, buf: buf,
          index: nmn_PacketBuffer_readerIndex(buf), copy: $rt_createByteArray(length) };
      }
      if (!state.dispatched) {
        try {
          nmn_PacketBuffer_getBytes(state.buf, state.index, state.copy);
          if ($rt_suspending()) { thread.push(state); return; }
          state.handled = receive(state.channel, new Uint8Array(state.copy.data), state.handler, state);
        } catch (error) { if (report) report(error); return; }
        state.dispatched = true;
      }
      if (flush) {
        flush(state);
        if ($rt_suspending()) { thread.push(state); return; }
      }
      if (!state.handled) return original.call(this, state.handler, state.packet);
    };
  }

  /* Both logical server modes execute these same TeaVM symbols. Keep the
   * JAR runtime separate from the page, even in single-thread mode. */
  function singleplayer(global, bridge, worker) {
    var runtime = null;
    var collecting = null, activeServer = null;
    var prepare = null;
    var prepared = false;
    function flushPlayerPayloads(state) {
      var item;
      while (state.index < state.packets.length) {
        item = state.packets[state.index];
        if (state.step === 0) {
          var bytes = inb_Unpooled_buffer0($rt_createByteArrayFromData(new Int8Array(item.bytes)), item.bytes.length);
          if ($rt_suspending()) return;
          bytes.$writerIndex1 = item.bytes.length;
          item.packet = nmnps_SPacketCustomPayload__init_($rt_str(item.channel), nmn_PacketBuffer__init_(bytes));
          state.step = 1;
        }
        nmn_NetHandlerPlayServer_sendPacket(item.connection, item.packet);
        if ($rt_suspending()) return;
        state.index++;
        state.step = 0;
      }
    }
    bridge.useSingleplayerRuntime = function (value) { runtime = value; };
    /* batch17: World.updateEntities' removeErroring branches and
     * ForgeHooks.getPlayerVisibilityDistance read these through the
     * forgejsTickBridge — singleplayer() installs them on the page bridge
     * and on the integrated worker's bridge alike. The flag default is
     * vanilla false, and a worker without the runtime never sees a true. */
    bridge.__forgejsTickHooks = 1;
    bridge.removeErroringTick = function (kind, report) {
      var flag = false;
      try { flag = !!runtime.getStatic('net.minecraftforge.common.ForgeModContainer', kind, 'Z'); }
      catch (error) { flag = false; }
      if (!flag) return 0;
      try { (global.console && (global.console.error || global.console.log) || function () {})('[forgejs] ' + kind + ': ' + report); }
      catch (error) { /* logging must never decide the tick */ }
      return 1;
    };
    bridge.getPlayerVisibilityDistance = function (player, xzDistance, maxXZDistance) {
      /* ForgeHooks.getPlayerVisibilityDistance: post PlayerEvent.Visibility,
       * scale by the modifier, clamp to the vanilla maximum. A runtime-less
       * realm (or a mod that throws) falls back to the modifier of 1. */
      var value = xzDistance;
      try {
        if (runtime) {
          var event = runtime.makeEvent('net.minecraftforge.event.entity.player.PlayerEvent$Visibility', { entity: player });
          runtime.bus.postFromClient(event);
          value = (typeof event.getVisibilityModifier === 'function' ? event.getVisibilityModifier() : 1) * xzDistance;
        }
      } catch (error) { value = xzDistance; }
      return value >= maxXZDistance ? maxXZDistance : value;
    };
    if (typeof nmn_NetHandlerPlayServer_processCustomPayload === 'function') {
      nmn_NetHandlerPlayServer_processCustomPayload = customPayloadHook(nmn_NetHandlerPlayServer_processCustomPayload,
        nmnpc_CPacketCustomPayload_getChannelName, nmnpc_CPacketCustomPayload_getBufferData,
        function (channel) { return runtime?.registry.hasChannel(channel); },
        function (channel, bytes, handler, state) {
          state.packets = []; state.index = 0; state.step = 0;
          var previous = collecting, previousServer = activeServer;
          collecting = state.packets;
          activeServer = handler.$serverController;
          try { return runtime?.receiveServerPayload(channel, bytes, handler); }
          finally { collecting = previous; activeServer = previousServer; }
        },
        function (error) { global.console.warn('[forgejs] server custom payload rejected', error); }, 32767, flushPlayerPayloads);
    }

    bridge.queuePlayerPayload = function (channel, player, bytes) {
      if (!collecting) throw new Error('ForgeJS sendTo requires an active server event');
      if (player && player.$connection0) collecting.push({ channel: channel, connection: player.$connection0, bytes: bytes });
    };
    /* Forge's OpenGui ships as an FML payload. Unlike queuePlayerPayload it
     * needs no active server event — a GUI can open from any server code, not
     * only while a client payload is being answered — so the packet is built
     * and written here, the same construction flushPlayerPayloads performs
     * for queued replies. */
    bridge.sendOpenGui = function (player, bytes) {
      if (!player || !player.$connection0 || !bytes) return;
      var buffer = inb_Unpooled_buffer0($rt_createByteArrayFromData(new Int8Array(bytes)), bytes.length);
      if ($rt_suspending()) return;
      buffer.$writerIndex1 = bytes.length;
      var packet = nmnps_SPacketCustomPayload__init_($rt_str('FML'), nmn_PacketBuffer__init_(buffer));
      if ($rt_suspending()) return;
      nmn_NetHandlerPlayServer_sendPacket(player.$connection0, packet);
    };

    bridge.queueBroadcastPayload = function (channel, route, target, bytes) {
      if (!collecting) throw new Error('ForgeJS broadcast requires an active server event');
      if (route === 'tracking') {
        // Forge's Entity overload uses the entity tracker; TargetPoint uses
        // the chunk watch list, ignoring Y and radius.
        if (Number.isInteger(target?.$entityId)) {
          var tracker = target.$world0?.$theEntityTracker?.$trackedEntityHashTable;
          var entry = tracker && nmu_IntHashMap_lookup(tracker, target.$entityId);
          var buckets = entry?.$trackedEntity === target && entry.$trackingPlayers?.$backingMap?.$elementData?.data;
          if (buckets) for (var bucket of buckets) {
            for (var node = bucket; node; node = node.$next5) bridge.queuePlayerPayload(channel, node.$key, bytes);
          }
        } else {
          var dimension = target?.dimension;
          var index = dimension === 0 ? 0 : dimension === -1 ? 1 : dimension === 1 ? 2 : -1;
          var chunks = activeServer?.$worldServers?.data[index]?.$playerChunkMap;
          if (chunks && Number.isFinite(target.x) && Number.isFinite(target.z)) {
            var watched = nmsm_PlayerChunkMap_getEntry(chunks, Math.floor(target.x) >> 4, Math.floor(target.z) >> 4)?.$players4;
            for (var w = 0; watched && w < watched.$size4; w++) bridge.queuePlayerPayload(channel, watched.$a0.data[w], bytes);
          }
        }
        return;
      }
      var list = activeServer?.$playerList?.$playerEntityList, entries = list?.$a0?.data;
      if (!entries) return;
      for (var i = 0; i < list.$size4; i++) {
        var player = entries[i];
        if (!player?.$connection0) continue;
        if (route === 'dimension' && player.$dimension !== target) continue;
        if (route === 'around') {
          if (player.$dimension !== target.dimension) continue;
          var dx = player.$posX - target.x, dy = player.$posY - target.y, dz = player.$posZ - target.z;
          if (!(dx * dx + dy * dy + dz * dz < target.range * target.range)) continue;
        }
        bridge.queuePlayerPayload(channel, player, bytes);
      }
    };

    /* Native packet methods may suspend. Resume the same operation on the
     * same TeaVM thread before proceeding to the next packet or vanilla call. */
    function eventHook(original, event, entityIndex, after) {
      return function () {
        var thread = $rt_nativeThread(), state = null, result;
        if ($rt_resuming()) {
          state = thread.pop();
        } else if (runtime) {
          var target = arguments[entityIndex];
          if (target && target.$world0 && !target.$world0.$isRemote) {
            state = { args: arguments, packets: [], index: 0, step: 0, stage: after ? 0 : 1 };
          }
        }
        if (!state) {
          result = original.apply(null, arguments);
          if ($rt_suspending()) thread.push(null);
          return result;
        }
        if (state.stage === 0) {
          result = original.apply(null, state.args);
          if ($rt_suspending()) { thread.push(state); return; }
          state.stage = 1;
        }
        if (state.stage === 1) {
          var entity = state.args[entityIndex];
          if (runtime && entity && entity.$world0 && !entity.$world0.$isRemote) {
            var previous = collecting, previousServer = activeServer;
            collecting = state.packets;
            activeServer = entity.$mcServer1 || entity.$connection0?.$serverController;
            try {
              runtime.nativeAttachEntity(entity);
              state.canceled = runtime.bus.postFromClient(runtime.makeEvent(event,
                after ? { player: entity } : { entity: entity }));
            } finally { collecting = previous; activeServer = previousServer; }
          }
          state.stage = 2;
        }
        if (state.stage === 2) {
          flushPlayerPayloads(state);
          if ($rt_suspending()) { thread.push(state); return; }
          state.stage = 3;
        }
        if (after || state.canceled) return;
        result = original.apply(null, state.args);
        if ($rt_suspending()) thread.push(state);
        return result;
      };
    }

    if (typeof nme_EntityLivingBase_onUpdate !== 'function' ||
        typeof nmsm_ServerConfigurationManager_initializeConnectionToPlayer !== 'function') return;
    nme_EntityLivingBase_onUpdate = eventHook(nme_EntityLivingBase_onUpdate,
      'net.minecraftforge.event.entity.living.LivingEvent$LivingUpdateEvent', 0, false);
    nmsm_ServerConfigurationManager_initializeConnectionToPlayer = eventHook(
      nmsm_ServerConfigurationManager_initializeConnectionToPlayer,
      'net.minecraftforge.fml.common.gameevent.PlayerEvent$PlayerLoggedInEvent', 2, true);

    function deliver(target, method, args) {
      if (!target) return;
      try { target[method].apply(target, args); }
      catch (error) { global.console.error('[forgejs] ' + method + ' failed', error); }
    }
    if (typeof nms_MinecraftServer_tick === 'function') {
      nms_MinecraftServer_tick = lifecycle(nms_MinecraftServer_tick, function () {
        deliver(runtime, 'nativeTick', ['START']);
      }, function () { deliver(runtime, 'nativeTick', ['END']); });
    }
    function serverWorlds(server, phase) {
      var worlds = server.$worldServers && server.$worldServers.data;
      if (!worlds) return;
      for (var i = 0; i < worlds.length; i++) {
        if (worlds[i]) deliver(runtime, 'nativeWorld', [phase, worlds[i]]);
      }
    }
    var startingServers = new WeakMap();
    function serverStarting(server) {
      if (startingServers.get(server) !== false) return;
      startingServers.set(server, true);
      serverWorlds(server, 'Load');
      deliver(runtime, 'nativeServerStarting', [server]);
    }
    // The integrated server updates its startup message after loading worlds
    // and wiring the player save manager, before setting serverRunning.
    if (typeof nms_MinecraftServer_setUserMessage === 'function') {
      nms_MinecraftServer_setUserMessage = lifecycle(nms_MinecraftServer_setUserMessage, function (server) {
        if (server.$playerList && server.$playerList.$playerNBTManagerObj && server.$worldServers?.data?.[0]) serverStarting(server);
      });
    }
    if (typeof nless_EaglerMinecraftServer_startServer === 'function') {
      nless_EaglerMinecraftServer_startServer = lifecycle(nless_EaglerMinecraftServer_startServer, function (server) {
        startingServers.set(server, false);
        deliver(runtime, 'nativeServerAboutToStart', [server]);
        return server;
      }, function (server, _, result) {
        if (result && server) {
          serverStarting(server);
          deliver(runtime, 'nativeServerStarted', [server]);
        }
        if (server) startingServers.delete(server);
      });
    } else if (typeof nms_MinecraftServer_loadAllWorlds === 'function') {
      nms_MinecraftServer_loadAllWorlds = lifecycle(nms_MinecraftServer_loadAllWorlds, null,
        function (_, args) { serverWorlds(args[0], 'Load'); });
    }
    if (typeof nms_MinecraftServer_stopServer === 'function') {
      nms_MinecraftServer_stopServer = lifecycle(nms_MinecraftServer_stopServer, function (server) {
        deliver(runtime, 'nativeServerStopping', [server]);
        var worlds = server.$worldServers && server.$worldServers.data;
        return { server: server, worlds: worlds ? worlds.slice() : [] };
      }, function (state) {
        if (!state) return;
        for (var i = 0; i < state.worlds.length; i++) if (state.worlds[i]) deliver(runtime, 'nativeWorld', ['Unload', state.worlds[i]]);
        deliver(runtime, 'nativeServerStopped', [state.server]);
      });
    }
    if (typeof nmw_WorldServer_saveAllChunks === 'function') {
      nmw_WorldServer_saveAllChunks = lifecycle(nmw_WorldServer_saveAllChunks, null,
        function (_, args) { deliver(runtime, 'nativeWorld', ['Save', args[0]]); });
    }
    // A full client packet allocates a chunk without calling Chunk.onChunkLoad.
    // Wait until its sections have been decoded before exposing it to mods.
    var clientChunks = new WeakMap();
    function clientChunk(chunk, world, phase) {
      if (!bridge.clientLifecycleRuntime) return;
      var chunks = clientChunks.get(world), x = chunk.$xPosition, z = chunk.$zPosition;
      var key = x + ',' + z, previous = chunks?.get(key);
      if (phase === 'Load') {
        if (previous === chunk) return;
        if (!chunks) { chunks = new Map(); clientChunks.set(world, chunks); }
        chunks.set(key, chunk);
        if (previous) deliver(bridge.clientLifecycleRuntime, 'nativeChunk', ['Unload', previous, world, x, z]);
      } else {
        if (previous !== chunk) return;
        chunks.delete(key);
      }
      deliver(bridge.clientLifecycleRuntime, 'nativeChunk', [phase, chunk, world, x, z]);
    }
    bridge.flushForgeClientChunks = function (world) {
      var chunks = world && clientChunks.get(world);
      if (!chunks) return;
      clientChunks.delete(world);
      chunks.forEach(function (chunk) {
        deliver(bridge.clientLifecycleRuntime, 'nativeChunk', ['Unload', chunk, world, chunk.$xPosition, chunk.$zPosition]);
      });
    };
    function chunkEvent(original, phase) {
      return lifecycle(original, null, function (_, args) {
        var chunk = args[0], world = chunk.$worldObj2 || chunk.$worldObj4;
        if (!world) return;
        if (world.$isRemote) clientChunk(chunk, world, phase);
        else deliver(runtime, 'nativeChunk', [phase, chunk, world, chunk.$xPosition, chunk.$zPosition]);
      });
    }
    if (typeof nmwc_Chunk_fillChunk === 'function') {
      nmwc_Chunk_fillChunk = lifecycle(nmwc_Chunk_fillChunk, null, function (_, args) {
        var chunk = args[0], world = chunk.$worldObj2 || chunk.$worldObj4;
        if (world?.$isRemote && args[3]) clientChunk(chunk, world, 'Load');
      });
    }
    if (typeof nmwc_Chunk_onChunkLoad === 'function') nmwc_Chunk_onChunkLoad = chunkEvent(nmwc_Chunk_onChunkLoad, 'Load');
    if (typeof nmwc_Chunk_onChunkUnload === 'function') nmwc_Chunk_onChunkUnload = chunkEvent(nmwc_Chunk_onChunkUnload, 'Unload');

    function generation(phase, world, rand, pos, extra) {
      if (!runtime || !world || world.$isRemote) return null;
      try { return runtime.nativeGeneration(phase, world, rand, pos, extra); }
      catch (error) { global.console.error('[forgejs] terrain hook failed', error); return null; }
    }
    function generationPair(original, prefix, details) {
      return lifecycle(original, function () {
        var data = details.apply(null, arguments);
        generation(prefix + 'Pre', data.world, data.rand, data.pos, data.extra);
        return data;
      }, function (data) { generation(prefix + 'Post', data.world, data.rand, data.pos, data.extra); });
    }
    if (typeof nmwb_Biome_decorate === 'function') {
      nmwb_Biome_decorate = lifecycle(nmwb_Biome_decorate, function (biome, world, rand, pos) {
        if (!runtime || !world || world.$isRemote || seenDecorators.has(biome)) return;
        seenDecorators.add(biome);
        var original = biome.$theBiomeDecorator;
        var event = generation('BiomeEvent$CreateDecorator', world, rand, pos, { biome: biome, original: original, replacement: original });
        var replacement = event && event.getNewBiomeDecorator();
        if (replacement && typeof replacement.$decorate === 'function') biome.$theBiomeDecorator = replacement;
      });
    }
    var seenDecorators = new WeakSet();
    function noiseGenerators(generator, world, rand, context, fields) {
      var keys = Object.keys(fields);
      var initial = keys.map(function (key) { return generator['$' + fields[key]]; });
      if (initial.some(function (value) { return !value; })) return;
      try {
        var result = runtime.nativeNoise(context, world, rand, initial);
        keys.forEach(function (key, index) {
          var next = result && result[key];
          if (next && next instanceof initial[index].constructor) generator['$' + fields[key]] = next;
        });
      } catch (error) { global.console.error('[forgejs] generator noise hook failed', error); }
    }
    if (typeof nmwg_ChunkGeneratorOverworld__init_ === 'function') {
      var mapGenerators = {
        caveGenerator: 'CAVE', strongholdGenerator: 'STRONGHOLD', villageGenerator: 'VILLAGE',
        mineshaftGenerator: 'MINESHAFT', scatteredFeatureGenerator: 'SCATTERED_FEATURE',
        ravineGenerator: 'RAVINE', oceanMonumentGenerator: 'OCEAN_MONUMENT', field_191060_C: 'WOODLAND_MANSION'
      };
      nmwg_ChunkGeneratorOverworld__init_ = lifecycle(nmwg_ChunkGeneratorOverworld__init_, null, function (_, args) {
        var target = args[0], world = args[1];
        if (!runtime || !world || world.$isRemote) return;
        noiseGenerators(target, world, target.$rand9, 'Overworld', {
          lperlin1: 'minLimitPerlinNoise', lperlin2: 'maxLimitPerlinNoise', perlin: 'mainPerlinNoise',
          height: 'surfaceNoise', scale: 'scaleNoise', depth: 'depthNoise', forest: 'forestNoise'
        });
        Object.keys(mapGenerators).forEach(function (field) {
          var original = target['$' + field];
          if (!original) return;
          try {
            var replacement = runtime.nativeMapGenerator(world, original, mapGenerators[field]);
            // The compiled generator calls concrete TeaVM methods as well as
            // virtual ones. A hosted or unrelated generator cannot occupy it.
            if (replacement && replacement instanceof original.constructor) target['$' + field] = replacement;
          } catch (error) { global.console.error('[forgejs] map generator hook failed', error); }
        });
      });
    }
    var decorationThreads = new WeakMap();
    if (typeof nmwb_BiomeDecorator_genDecorations === 'function') {
      var decorateNative = lifecycle(nmwb_BiomeDecorator_genDecorations, function (decorator, biome, world, rand) {
        var thread = $rt_nativeThread(), pos = decorator.$chunkPos;
        if (!runtime || !thread || !pos || !world || world.$isRemote) return null;
        var chunk = nmum_ChunkPos__init_1(pos.$x0 >> 4, pos.$z0 >> 4);
        var state = { previous: decorationThreads.get(thread), pos: pos, chunk: chunk, world: world, rand: rand, allow: Object.create(null) };
        decorationThreads.set(thread, state);
        generation('DecorateBiomeEvent$Pre', world, rand, pos, { chunk: chunk });
        return state;
      }, function (state) {
        if (!state) return;
        var thread = $rt_nativeThread();
        if (state.previous) decorationThreads.set(thread, state.previous);
        else decorationThreads.delete(thread);
        generation('DecorateBiomeEvent$Post', state.world, state.rand, state.pos, { chunk: state.chunk });
      });
      nmwb_BiomeDecorator_genDecorations = function () {
        try { return decorateNative.apply(this, arguments); }
        catch (error) { decorationThreads.delete($rt_nativeThread()); throw error; }
      };
    }
    function decorationFeature(original, kind) {
      return function (generator, world, rand, pos) {
        var state = !$rt_resuming() && decorationThreads.get($rt_nativeThread());
        if (state && world === state.world) {
          if (!(kind in state.allow)) {
            try { state.allow[kind] = runtime.nativeDecoration(world, rand, state.pos, state.chunk, pos, kind); }
            catch (error) { global.console.error('[forgejs] decoration hook failed', error); state.allow[kind] = true; }
          }
          if (!state.allow[kind]) return 0;
        }
        return original.apply(this, arguments);
      };
    }
    if (typeof nmwgf_WorldGenFlowers_generate === 'function') nmwgf_WorldGenFlowers_generate = decorationFeature(nmwgf_WorldGenFlowers_generate, 'FLOWERS');
    if (typeof nmwgf_WorldGenTallGrass_generate === 'function') nmwgf_WorldGenTallGrass_generate = decorationFeature(nmwgf_WorldGenTallGrass_generate, 'GRASS');
    if (typeof nmwgf_WorldGenCactus_generate === 'function') nmwgf_WorldGenCactus_generate = decorationFeature(nmwgf_WorldGenCactus_generate, 'CACTUS');
    if (typeof nmwgf_WorldGenReed_generate === 'function') nmwgf_WorldGenReed_generate = decorationFeature(nmwgf_WorldGenReed_generate, 'REED');
    if (typeof nmwgf_WorldGenWaterlily_generate === 'function') nmwgf_WorldGenWaterlily_generate = decorationFeature(nmwgf_WorldGenWaterlily_generate, 'LILYPAD');
    if (typeof nmwgf_WorldGenDeadBush_generate === 'function') nmwgf_WorldGenDeadBush_generate = decorationFeature(nmwgf_WorldGenDeadBush_generate, 'DEAD_BUSH');
    if (typeof nmwgf_WorldGenPumpkin_generate === 'function') nmwgf_WorldGenPumpkin_generate = decorationFeature(nmwgf_WorldGenPumpkin_generate, 'PUMPKIN');
    if (typeof nmwb_BiomeDecorator_generateOres === 'function') {
      nmwb_BiomeDecorator_generateOres = generationPair(nmwb_BiomeDecorator_generateOres, 'Ore', function (decorator, world, rand) {
        return { world: world, rand: rand, pos: decorator.$chunkPos };
      });
    }
    function standardOre(original) {
      var ores = ['dirt', 'gravel', 'diorite', 'granite', 'andesite', 'coal', 'iron', 'gold', 'redstone', 'diamond', 'lapis'];
      return function (decorator, world, rand, count, generator) {
        if (!$rt_resuming() && runtime && world && !world.$isRemote && generator) {
          var kind = 'CUSTOM';
          for (var i = 0; i < ores.length; i++) if (decorator['$' + ores[i] + 'Gen'] === generator) { kind = ores[i].toUpperCase(); break; }
          try { if (!runtime.nativeOre(world, rand, decorator.$chunkPos, generator, kind)) return; }
          catch (error) { global.console.error('[forgejs] ore hook failed', error); }
        }
        return original.apply(this, arguments);
      };
    }
    if (typeof nmwb_BiomeDecorator_genStandardOre1 === 'function') nmwb_BiomeDecorator_genStandardOre1 = standardOre(nmwb_BiomeDecorator_genStandardOre1);
    if (typeof nmwb_BiomeDecorator_genStandardOre2 === 'function') nmwb_BiomeDecorator_genStandardOre2 = standardOre(nmwb_BiomeDecorator_genStandardOre2);
    /* Per-feature TerrainGen.decorate gate for call sites the WorldGen
     * wrappers cannot see: biome-subclass features that run outside the
     * genDecorations window, and decorator dispatches that skip whole loops.
     * Inside the window the shared allow-cache keeps one event per kind per
     * chunk; a resume re-entry returns the prior decision instead of
     * re-posting. No bridge or a remote world stays on the vanilla path. */
    bridge.canDecorate = function (world, rand, pos, kind) {
      if ($rt_resuming()) return true;
      if (!runtime || !world || world.$isRemote) return true;
      try {
        var state = decorationThreads.get($rt_nativeThread());
        var active = state && state.world === world ? state : null;
        if (active && kind in active.allow) return active.allow[kind];
        var origin = active ? active.pos : pos;
        var chunk = active ? active.chunk : nmum_ChunkPos__init_1(pos.$x0 >> 4, pos.$z0 >> 4);
        var allowed = runtime.nativeDecoration(world, rand, origin, chunk, pos, kind);
        if (active) active.allow[kind] = allowed;
        return allowed;
      } catch (error) {
        global.console.error('[forgejs] decorate gate failed', error);
        return true;
      }
    };
    /* OreGenEvent.Pre/Post around a decorate-local ore pass (BiomeHills
     * emeralds + silverfish run outside BiomeDecorator.generateOres), plus
     * the per-ore TerrainGen.generateOre gate for the same call sites. */
    bridge.oreGenPhase = function (world, rand, pos, phase) {
      generation('Ore' + phase, world, rand, pos);
    };
    bridge.canGenerateOre = function (world, rand, pos, generator, kind) {
      if ($rt_resuming()) return true;
      if (!runtime || !world || world.$isRemote) return true;
      try {
        return runtime.nativeOre(world, rand, pos, generator, kind);
      } catch (error) {
        global.console.error('[forgejs] ore hook failed', error);
        return true;
      }
    };
    if (typeof nmb_BlockSapling_generateTree === 'function') {
      var growTree = nmb_BlockSapling_generateTree;
      nmb_BlockSapling_generateTree = function (block, world, pos, state, rand) {
        if (!$rt_resuming()) {
          var event = generation('SaplingGrowTreeEvent', world, rand, pos);
          if (event && (event.getResult() === 'DENY' || event.getResult() && event.getResult().$enumName === 'DENY')) return;
        }
        return growTree.apply(this, arguments);
      };
    }

    var populationThreads = new WeakMap(), initializedDimensions = new WeakSet();
    function dimensionGenerators(generator, world, dimension) {
      if (dimension !== 'nether' && dimension !== 'end' || initializedDimensions.has(generator)) return;
      initializedDimensions.add(generator);
      if (dimension === 'nether') noiseGenerators(generator, world, generator.$rand10, 'Hell', {
        lperlin1: 'lperlinNoise10', lperlin2: 'lperlinNoise20', perlin: 'perlinNoise10',
        perlin2: 'slowsandGravelNoiseGen', perlin3: 'netherrackExculsivityNoiseGen', scale: 'scaleNoise0', depth: 'depthNoise0'
      });
      else noiseGenerators(generator, world, generator.$rand8, 'End', {
        lperlin1: 'lperlinNoise1', lperlin2: 'lperlinNoise2', perlin: 'perlinNoise1',
        scale: 'noiseGen5', depth: 'noiseGen6', island: 'islandNoise'
      });
      var fields = dimension === 'nether' ? { genNetherBridge: 'NETHER_BRIDGE', genNetherCaves: 'NETHER_CAVE' } : { endCityGen: 'END_CITY' };
      Object.keys(fields).forEach(function (field) {
        var original = generator['$' + field];
        if (!original) return;
        try {
          var next = runtime.nativeMapGenerator(world, original, fields[field]);
          if (next && next instanceof original.constructor) generator['$' + field] = next;
        } catch (error) { global.console.error('[forgejs] dimension generator hook failed', error); }
      });
    }
    function populationHook(original, kind, worldField, randomField) {
      var wrapped = lifecycle(original, function (generator, x, z) {
        var thread = $rt_nativeThread(), world = generator[worldField];
        if (!thread || !runtime || !world || world.$isRemote) return null;
        dimensionGenerators(generator, world, kind);
        var scope = { generator: generator, world: world, rand: generator[randomField], x: x, z: z,
          kind: kind, village: false, allowed: Object.create(null), previous: populationThreads.get(thread) };
        populationThreads.set(thread, scope);
        runtime.nativePopulation('Pre', generator, world, scope.rand, x, z, false);
        return scope;
      }, function (scope) {
        if (!scope) return;
        var thread = $rt_nativeThread();
        if (scope.previous) populationThreads.set(thread, scope.previous);
        else populationThreads.delete(thread);
        runtime.nativePopulation('Post', scope.generator, scope.world, scope.rand, scope.x, scope.z, scope.village);
      });
      return function () {
        try { return wrapped.apply(this, arguments); }
        catch (error) { populationThreads.delete($rt_nativeThread()); throw error; }
      };
    }
    function hookPopulation(cls, original, kind, world, random) {
      var wrapped = populationHook(original, kind, world, random);
      bindVirtual(cls, '$populate', wrapped);
      return wrapped;
    }
    if (typeof nmwg_ChunkGeneratorOverworld_populate === 'function') nmwg_ChunkGeneratorOverworld_populate = hookPopulation(nmwg_ChunkGeneratorOverworld, nmwg_ChunkGeneratorOverworld_populate, 'overworld', '$worldObj15', '$rand9');
    if (typeof nmwg_ChunkGeneratorFlat_populate === 'function') nmwg_ChunkGeneratorFlat_populate = hookPopulation(nmwg_ChunkGeneratorFlat, nmwg_ChunkGeneratorFlat_populate, 'overworld', '$worldObj14', '$random6');
    if (typeof nmwg_ChunkGeneratorHell_populate === 'function') nmwg_ChunkGeneratorHell_populate = hookPopulation(nmwg_ChunkGeneratorHell, nmwg_ChunkGeneratorHell_populate, 'nether', '$world13', '$rand10');
    if (typeof nmwg_ChunkGeneratorEnd_populate === 'function') nmwg_ChunkGeneratorEnd_populate = hookPopulation(nmwg_ChunkGeneratorEnd, nmwg_ChunkGeneratorEnd_populate, 'end', '$worldObj12', '$rand8');
    function beforeProvide(original, kind, worldField) {
      return lifecycle(original, function (generator) {
        var world = generator[worldField];
        if (runtime && world && !world.$isRemote) dimensionGenerators(generator, world, kind);
      });
    }
    if (typeof nmwg_ChunkGeneratorHell_provideChunk === 'function') {
      nmwg_ChunkGeneratorHell_provideChunk = beforeProvide(nmwg_ChunkGeneratorHell_provideChunk, 'nether', '$world13');
      bindVirtual(nmwg_ChunkGeneratorHell, '$provideChunk', nmwg_ChunkGeneratorHell_provideChunk);
    }
    if (typeof nmwg_ChunkGeneratorEnd_provideChunk === 'function') {
      nmwg_ChunkGeneratorEnd_provideChunk = beforeProvide(nmwg_ChunkGeneratorEnd_provideChunk, 'end', '$worldObj12');
      bindVirtual(nmwg_ChunkGeneratorEnd, '$provideChunk', nmwg_ChunkGeneratorEnd_provideChunk);
    }
    if (typeof nmwgs_MapGenStructure_generateStructure === 'function') {
      nmwgs_MapGenStructure_generateStructure = lifecycle(nmwgs_MapGenStructure_generateStructure, null, function (_, args, result) {
        var scope = populationThreads.get($rt_nativeThread());
        if (scope && result && args[0] instanceof nmwgs_MapGenVillage) scope.village = true;
      });
    }
    function allowedPopulation(scope, kind) {
      if (!kind) return true;
      if (!(kind in scope.allowed)) {
        // A listener can query the same world feature without reposting itself.
        scope.allowed[kind] = true;
        scope.allowed[kind] = runtime.nativePopulation('Populate', scope.generator, scope.world, scope.rand, scope.x, scope.z, scope.village, kind);
      }
      return scope.allowed[kind];
    }
    function populationFeature(original, classify) {
      return function (feature, world) {
        var scope = !$rt_resuming() && populationThreads.get($rt_nativeThread());
        if (scope && scope.world === world && !allowedPopulation(scope, classify(scope, feature))) return 0;
        return original.apply(this, arguments);
      };
    }
    if (typeof nmwgf_WorldGenDungeons_generate === 'function') nmwgf_WorldGenDungeons_generate = populationFeature(nmwgf_WorldGenDungeons_generate, function () { return 'DUNGEON'; });
    if (typeof nmwgf_WorldGenLakes_generate === 'function') nmwgf_WorldGenLakes_generate = populationFeature(nmwgf_WorldGenLakes_generate, function (_, lake) { return lake.$block11 === nmi_Blocks_LAVA || lake.$block11 === nmi_Blocks_FLOWING_LAVA ? 'LAVA' : 'LAKE'; });
    if (typeof nmwgf_WorldGenFire_generate === 'function') nmwgf_WorldGenFire_generate = populationFeature(nmwgf_WorldGenFire_generate, function (s) { return s.kind === 'nether' ? 'FIRE' : null; });
    function glowstone(scope) { return scope.kind === 'nether' ? 'GLOWSTONE' : null; }
    if (typeof nmwgf_WorldGenGlowStone1_generate === 'function') nmwgf_WorldGenGlowStone1_generate = populationFeature(nmwgf_WorldGenGlowStone1_generate, glowstone);
    if (typeof nmwgf_WorldGenGlowStone2_generate === 'function') nmwgf_WorldGenGlowStone2_generate = populationFeature(nmwgf_WorldGenGlowStone2_generate, glowstone);
    if (typeof nmwgf_WorldGenHellLava_generate === 'function') nmwgf_WorldGenHellLava_generate = populationFeature(nmwgf_WorldGenHellLava_generate, function (s, f) {
      return s.kind === 'nether' ? f === s.generator.$lavaTrapGen ? 'NETHER_LAVA2' : 'NETHER_LAVA' : null;
    });
    function endFeature(scope) { return scope.kind === 'end' ? 'CUSTOM' : null; }
    if (typeof nmwgf_WorldGenEndIsland_generate === 'function') nmwgf_WorldGenEndIsland_generate = populationFeature(nmwgf_WorldGenEndIsland_generate, endFeature);
    if (typeof nmwgf_WorldGenEndGateway_generate === 'function') nmwgf_WorldGenEndGateway_generate = populationFeature(nmwgf_WorldGenEndGateway_generate, endFeature);
    if (typeof nmw_WorldEntitySpawner_performWorldGenSpawning === 'function') {
      var spawnPopulation = nmw_WorldEntitySpawner_performWorldGenSpawning;
      nmw_WorldEntitySpawner_performWorldGenSpawning = function (world) {
        var scope = !$rt_resuming() && populationThreads.get($rt_nativeThread());
        if (scope && scope.world === world && !allowedPopulation(scope, 'ANIMALS')) return;
        return spawnPopulation.apply(this, arguments);
      };
    }
    function icePopulation(original) {
      return function (world) {
        var scope = !$rt_resuming() && populationThreads.get($rt_nativeThread());
        if (scope && scope.kind === 'overworld' && scope.world === world && !allowedPopulation(scope, 'ICE')) return 0;
        return original.apply(this, arguments);
      };
    }
    if (typeof nmw_World_canBlockFreezeWater === 'function') nmw_World_canBlockFreezeWater = icePopulation(nmw_World_canBlockFreezeWater);
    if (typeof nmw_World_canSnowAt === 'function') nmw_World_canSnowAt = icePopulation(nmw_World_canSnowAt);
    if (typeof nmwgf_WorldGenMinable_generate === 'function') {
      var minablePopulation = nmwgf_WorldGenMinable_generate;
      nmwgf_WorldGenMinable_generate = function (gen, world, rand) {
        var scope = !$rt_resuming() && populationThreads.get($rt_nativeThread());
        if (scope && scope.kind === 'nether' && scope.world === world) {
          if (gen === scope.generator.$magmaGen && !allowedPopulation(scope, 'NETHER_MAGMA')) return 0;
          if (gen === scope.generator.$quartzGen) {
            if (!('QUARTZ' in scope.allowed)) {
              scope.allowed.QUARTZ = true;
              scope.allowed.QUARTZ = runtime.nativeOre(world, rand, nmum_BlockPos__init_0(scope.x << 4, 0, scope.z << 4), gen, 'QUARTZ');
            }
            if (!scope.allowed.QUARTZ) return 0;
          }
        }
        return minablePopulation.apply(this, arguments);
      };
    }

    if (typeof nmb_BlockFarmland_updateTick === 'function') {
      var farmlandTick = nmb_BlockFarmland_updateTick;
      var wetFrame = {};
      nmb_BlockFarmland_updateTick = function (block, world, pos, state, rand) {
        var thread = $rt_nativeThread(), frame;
        if ($rt_resuming()) {
          var top = thread.stack[thread.stack.length - 1];
          if (!top || top.marker !== wetFrame) return farmlandTick.apply(this, arguments);
          frame = thread.pop();
        } else {
          var watered = false;
          if (runtime && world && !world.$isRemote) {
            try { watered = runtime.nativeFarmlandWater(world, pos); }
            catch (error) { global.console.error('[forgejs] farmland water hook failed', error); }
          }
          if (!watered) return farmlandTick.apply(this, arguments);
          frame = { marker: wetFrame, stage: 0, moisture: jl_Integer_valueOf0(7), state: state };
        }
        if (frame.stage === 0) {
          var wet = nmbs_BlockStateContainer$StateImplementation_withProperty(frame.state, nmb_BlockFarmland_MOISTURE, frame.moisture);
          if ($rt_suspending()) { thread.push(frame); return; }
          if (wet === frame.state) return;
          frame.state = wet;
          frame.stage = 1;
        }
        world.$setBlockState(pos, frame.state, 2);
        if ($rt_suspending()) thread.push(frame);
      };
    }

    if (typeof nmwc_Chunk !== 'undefined') bindVirtual(nmwc_Chunk, '$onChunkUnload', nmwc_Chunk_onChunkUnload);
    if (typeof nmwb_Biome !== 'undefined') bindVirtual(nmwb_Biome, '$decorate0', nmwb_Biome_decorate);
    if (typeof nmwb_BiomeDecorator !== 'undefined') {
      bindVirtual(nmwb_BiomeDecorator, '$genDecorations', nmwb_BiomeDecorator_genDecorations);
      bindVirtual(nmwb_BiomeDecorator, '$generateOres', nmwb_BiomeDecorator_generateOres);
    }
    if (typeof nmb_BlockFarmland !== 'undefined') bindVirtual(nmb_BlockFarmland, '$updateTick0', nmb_BlockFarmland_updateTick);

    if (worker) {
      var listen = nlessit_WorkerMain_setOnMessage$js_body$_3;
      var starting = false;
      nlessit_WorkerMain_setOnMessage$js_body$_3 = function (start) {
        listen(function (message) {
          if (starting) return;
          starting = true;
          if (!global.__forgejsServerReady) {
            try { global.importScripts.apply(global, global.__forgejsConfig.workerScripts); }
            catch (error) { global.console.error('[forgejs] integrated worker loading failed', error); }
          }
          Promise.resolve(global.__forgejsServerReady).catch(function (error) {
            global.console.error('[forgejs] integrated worker loading failed', error);
          }).then(function () { start(message); });
        });
      };
      return;
    }

    bridge.prepareSingleplayer = function (load) { prepare = load; };
    var start = nlesi_ClientPlatformSingleplayer_startIntegratedServer;
    nlesi_ClientPlatformSingleplayer_startIntegratedServer = function (forced) {
      var thread = $rt_nativeThread();
      if ($rt_resuming()) {
        var gate = thread.pop();
        if (gate) { forced = gate.forced; thread.status = 0; }
      } else if (thread && prepare && !prepared && (forced ||
          (nleit_TeaVMClientConfigAdapter_instance && nleit_TeaVMClientConfigAdapter_instance.$singleThreadMode))) {
        thread.suspend(function (resume) {
          Promise.resolve().then(prepare).catch(function (error) {
            console.error('[forgejs] singleplayer loading failed', error);
          }).then(function () { prepared = true; resume(); });
        });
        thread.push({ forced: forced });
        return;
      }
      var result = start(forced);
      if ($rt_suspending()) thread.push(null);
      return result;
    };

    var inline = nlesi_ClientPlatformSingleplayer_loadIntegratedServerSourceInline$js_body$_5;
    nlesi_ClientPlatformSingleplayer_loadIntegratedServerSourceInline$js_body$_5 = function (script, suffix) {
      var config = global.__forgejsConfig;
      if (!config || !config.workerScripts || !config.jars || !config.jars.length || !script.text) return inline(script, suffix);
      var settings = { __forgejsConfig: config, __forgejsMods: global.__forgejsMods,
        __forgejsModClass: global.__forgejsModClass, __forgejsIntegratedWorker: true };
      return new $rt_globals.Blob(['Object.assign(self,' + JSON.stringify(settings) + ');\n',
        script.text, suffix], { type: 'text/javascript;charset=utf8' });
    };
  }


  function installForgeServerShims() {
  /* Forge's weak-change notifier, installed on the Block prototypes the way
   * the Block patch adds the methods. World.updateComparatorOutputLevel calls
   * $onNeighborChange on every loaded horizontal neighbor and $getWeakChanges
   * on the block beyond a normal cube; the vanilla path used an isSameDiode
   * gate instead. The defaults are Forge's no-op / false, and the comparator
   * overrides keep vanilla's behavior: same-Y neighbors (and anything past a
   * solid block, which is what getWeakChanges === true restores) still get
   * neighborChanged. Compiled callers may suspend, so the override carries the
   * state machine and the call sites guard on $rt_suspending(). */
  nmb_Block.prototype.$onNeighborChange = function ($world, $pos, $neighbor) {};
  nmb_Block.prototype.$getWeakChanges = function ($world, $pos) { return false; };
  /* Forge's Block.isSideSolid default: the vanilla-equivalent short
   * circuit (fully-opaque + UP) plus the slab / farmland / stairs / snow /
   * hopper / compressed-power branches Forge added, falling back to
   * isNormalCube. canCreatureSpawn is Forge's spawn-hook default and
   * resolves to isSideSolid(UP) — vanilla only checked the ground
   * block's isFullyOpaque, so mods that override either hook get their
   * verdict where vanilla would have used the plain opacity test. */
  nmb_Block.prototype.$isSideSolid = function ($base_state, $world, $pos, $side) {
    /* Payload-style bodies name the receiver $this; this is a prototype
     * method, so the receiver is only reachable as this. Bind it before the
     * first branch or the slab / farmland / stairs / snow / hopper paths die
     * with "$this is not defined" the first time a mod (or the vanilla
     * spawn hook) asks whether a side is solid. */
    var $this = this;
    if (nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($base_state) && $side === nmu_EnumFacing_UP) {
      return true;
    }
    if ($this instanceof nmb_BlockSlab) {
      var $state = $this.$getActualState0($base_state, $world, $pos);
      return !!nmbs_BlockStateContainer$StateImplementation_isFullCube($base_state)
        || (nmbs_BlockStateContainer$StateImplementation_getValue($state, nmb_BlockSlab_HALF) === nmb_BlockSlab$EnumBlockHalf_TOP && $side === nmu_EnumFacing_UP)
        || (nmbs_BlockStateContainer$StateImplementation_getValue($state, nmb_BlockSlab_HALF) === nmb_BlockSlab$EnumBlockHalf_BOTTOM && $side === nmu_EnumFacing_DOWN);
    }
    if ($this instanceof nmb_BlockFarmland) {
      return $side !== nmu_EnumFacing_DOWN && $side !== nmu_EnumFacing_UP;
    }
    if ($this instanceof nmb_BlockStairs) {
      var $state1 = $this.$getActualState0($base_state, $world, $pos);
      var $flipped = nmbs_BlockStateContainer$StateImplementation_getValue($state1, nmb_BlockStairs_HALF) === nmb_BlockStairs$EnumHalf_TOP;
      var $shape = nmbs_BlockStateContainer$StateImplementation_getValue($state1, nmb_BlockStairs_SHAPE);
      var $facing = nmbs_BlockStateContainer$StateImplementation_getValue($state1, nmb_BlockStairs_FACING);
      if ($side === nmu_EnumFacing_UP) return $flipped;
      if ($side === nmu_EnumFacing_DOWN) return !$flipped;
      if ($facing === $side) return true;
      if ($flipped) {
        if ($shape === nmb_BlockStairs$EnumShape_INNER_LEFT) return $side === nmu_EnumFacing_rotateYCCW($facing);
        if ($shape === nmb_BlockStairs$EnumShape_INNER_RIGHT) return $side === nmu_EnumFacing_rotateY($facing);
      } else {
        if ($shape === nmb_BlockStairs$EnumShape_INNER_LEFT) return $side === nmu_EnumFacing_rotateY($facing);
        if ($shape === nmb_BlockStairs$EnumShape_INNER_RIGHT) return $side === nmu_EnumFacing_rotateYCCW($facing);
      }
      return false;
    }
    if ($this instanceof nmb_BlockSnow) {
      var $state2 = $this.$getActualState0($base_state, $world, $pos);
      return nmbs_BlockStateContainer$StateImplementation_getValue($state2, nmb_BlockSnow_LAYERS) >= 8;
    }
    if ($this instanceof nmb_BlockHopper && $side === nmu_EnumFacing_UP) {
      return true;
    }
    if ($this instanceof nmb_BlockCompressedPowered) {
      return true;
    }
    return !!nmbs_BlockStateContainer$StateImplementation_isNormalCube($base_state);
  };
  nmb_Block.prototype.$canCreatureSpawn = function ($state, $world, $pos, $type) {
    return this.$isSideSolid($state, $world, $pos, nmu_EnumFacing_UP);
  };
  /* Biome flower registry (Forge Biome.addFlower / addDefaultFlowers /
   * plantFlower): bonemeal on grass reads the weighted $flowers list, and
   * the base Biome ctor calls $addDefaultFlowers so subclass overrides
   * dispatch virtually. States are built against the per-block TYPE
   * property (BlockFlower caches getTypeProperty per instance). */
  nmwb_Biome.prototype.$addFlower = function ($state, $weight) {
    if (!this.$flowers)
      this.$flowers = [];
    this.$flowers.push({ state: $state, weight: $weight });
  };
  nmwb_Biome.prototype.$addDefaultFlowers = function () {
    nmb_BlockFlower$EnumFlowerType_$callClinit();
    var $yellowProp = nmb_BlockFlower_getTypeProperty(nmi_Blocks_YELLOW_FLOWER);
    this.$addFlower(nmbs_BlockStateContainer$StateImplementation_withProperty(nmi_Blocks_YELLOW_FLOWER.$defaultBlockState, $yellowProp, nmb_BlockFlower$EnumFlowerType_DANDELION), 20);
    var $redProp = nmb_BlockFlower_getTypeProperty(nmi_Blocks_RED_FLOWER);
    this.$addFlower(nmbs_BlockStateContainer$StateImplementation_withProperty(nmi_Blocks_RED_FLOWER.$defaultBlockState, $redProp, nmb_BlockFlower$EnumFlowerType_POPPY), 10);
  };
  /* Weighted pick + canBlockStay + place, replacing BlockGrass' bonemeal
   * flower path (no ju_WeightedRandom helper in the client — the roll and
   * subtraction loop is Forge's WeightedRandom.getTotalWeight semantics). */
  nmwb_Biome.prototype.$plantFlower = function ($world, $rand, $pos) {
    var $flowers = this.$flowers;
    if (!$flowers || !$flowers.length)
      return;
    var $total = 0, $i;
    for ($i = 0; $i < $flowers.length; $i++)
      $total += $flowers[$i].weight;
    if ($total <= 0)
      return;
    var $roll = nle_EaglercraftRandom_nextInt($rand, $total);
    var $entry = null;
    for ($i = 0; $i < $flowers.length; $i++) {
      $roll -= $flowers[$i].weight;
      if ($roll < 0) {
        $entry = $flowers[$i];
        break;
      }
    }
    if ($entry === null || $entry.state === null)
      return;
    var $block = $entry.state.$block;
    if ($block instanceof nmb_BlockBush && !$block.$canBlockStay($world, $pos, $entry.state))
      return;
    $world.$setBlockState($pos, $entry.state, 3);
  };
  nmwb_BiomePlains.prototype.$addDefaultFlowers = function () {
    nmb_BlockFlower$EnumFlowerType_$callClinit();
    var $red = nmi_Blocks_RED_FLOWER, $yel = nmi_Blocks_YELLOW_FLOWER;
    var $redProp = nmb_BlockFlower_getTypeProperty($red);
    var $yellowProp = nmb_BlockFlower_getTypeProperty($yel);
    var $redState = $red.$defaultBlockState;
    var $tulips = [nmb_BlockFlower$EnumFlowerType_ORANGE_TULIP, nmb_BlockFlower$EnumFlowerType_RED_TULIP, nmb_BlockFlower$EnumFlowerType_PINK_TULIP, nmb_BlockFlower$EnumFlowerType_WHITE_TULIP];
    for (var $i = 0; $i < 4; $i++)
      this.$addFlower(nmbs_BlockStateContainer$StateImplementation_withProperty($redState, $redProp, $tulips[$i]), 3);
    this.$addFlower(nmbs_BlockStateContainer$StateImplementation_withProperty($redState, $redProp, nmb_BlockFlower$EnumFlowerType_POPPY), 20);
    this.$addFlower(nmbs_BlockStateContainer$StateImplementation_withProperty($redState, $redProp, nmb_BlockFlower$EnumFlowerType_HOUSTONIA), 20);
    this.$addFlower(nmbs_BlockStateContainer$StateImplementation_withProperty($redState, $redProp, nmb_BlockFlower$EnumFlowerType_OXEYE_DAISY), 20);
    this.$addFlower(nmbs_BlockStateContainer$StateImplementation_withProperty($yel.$defaultBlockState, $yellowProp, nmb_BlockFlower$EnumFlowerType_DANDELION), 30);
  };
  nmwb_BiomeSwamp.prototype.$addDefaultFlowers = function () {
    nmb_BlockFlower$EnumFlowerType_$callClinit();
    var $redProp = nmb_BlockFlower_getTypeProperty(nmi_Blocks_RED_FLOWER);
    this.$addFlower(nmbs_BlockStateContainer$StateImplementation_withProperty(nmi_Blocks_RED_FLOWER.$defaultBlockState, $redProp, nmb_BlockFlower$EnumFlowerType_BLUE_ORCHID), 10);
  };
  nmwb_BiomeForest.prototype.$initFlowerForestFlowers = function () {
    nmb_BlockFlower$EnumFlowerType_$callClinit();
    var $values = nmb_BlockFlower$EnumFlowerType_values();
    if (this.$flowers)
      this.$flowers.length = 0;
    else
      this.$flowers = [];
    var $redProp = nmb_BlockFlower_getTypeProperty(nmi_Blocks_RED_FLOWER);
    var $redState = nmi_Blocks_RED_FLOWER.$defaultBlockState;
    for (var $i = 0; $i < $values.length; $i++) {
      var $type = $values[$i];
      if ($type.$blockType0 === nmb_BlockFlower$EnumFlowerColor_YELLOW)
        continue;
      if ($type === nmb_BlockFlower$EnumFlowerType_BLUE_ORCHID)
        $type = nmb_BlockFlower$EnumFlowerType_POPPY;
      this.$addFlower(nmbs_BlockStateContainer$StateImplementation_withProperty($redState, $redProp, $type), 10);
    }
  };
  /* Forge Block.isReplaceableOreGen — the default target test (a matcher
   * against the position's state) that ore generators consult; mods override
   * it per block to widen or narrow what their ores replace.
   * Dispatch keys are numbered per interface in this payload: guava Predicate
   * lands as $apply2 (BlockMatcher's metadata registers "$apply2"), Function
   * as $apply, juf Predicate as $test — so try the signature's key first
   * instead of assuming one name, and let an unrecognised shape read as
   * no-match rather than throw (crash: "$target.$apply is not a function"
   * out of BiomeHills.decorate during chunk populate). */
  nmb_Block.prototype.$isReplaceableOreGen = function ($state, $world, $pos, $target) {
    if ($target == null) return false;
    if (typeof $target === 'function') return !!$target($state);
    var $fn = typeof $target.$apply2 === 'function' ? $target.$apply2
            : typeof $target.$apply === 'function' ? $target.$apply
            : typeof $target.$test === 'function' ? $target.$test
            : null;
    return $fn ? !!$fn.call($target, $state) : false;
  };
  /* Forge WorldBorder.removeListener — WorldServerMulti.saveLevel already
   * unlinks its border listener inline (the client lacked this method);
   * expose the same removal to world code and mods that add listeners. */
  nmwb_WorldBorder.prototype.removeListener = function ($listener) {
    var $listeners = this.$listeners1;
    if (!$listeners) return;
    var $arr = $listeners.$array1.data;
    for (var $k = 0; $k < $listeners.$size0; $k++) {
      if ($arr[$k] === $listener) {
        ju_ArrayList_remove($listeners, $k);
        return;
      }
    }
  };
  /* ChunkCache implements IBlockAccess.isSideSolid with the same bounds
   * discipline as its other reads: out-of-height or outside the cached
   * region falls back to the caller's default instead of touching the
   * chunk array. */
  nmw_ChunkCache.prototype.$isSideSolid = function ($pos, $side, $default) {
    var $y = $pos.$y0;
    if ($y < 0 || $y >= 256) return $default;
    var $i = ($pos.$x0 >> 4) - this.$chunkX1 | 0;
    var $j = ($pos.$z0 >> 4) - this.$chunkZ1 | 0;
    if ($i < 0 || $i >= this.$chunkArray.data.length || $j < 0 || $j >= this.$chunkArray.data[$i].data.length || this.$chunkArray.data[$i].data[$j] === null) {
      return $default;
    }
    var $state = this.$chunkArray.data[$i].data[$j].$getBlockState($pos);
    return !!$state.$block.$isSideSolid($state, this, $pos, $side);
  };
  /* World implements the pulled-up IBlockAccess.isSideSolid (World.patch):
   * unloaded or empty chunk answers the caller's default, otherwise the
   * state's block decides. isBlockLoaded is checked first, so the chunk and
   * state reads below always hit loaded storage and never suspend; a bare
   * two-argument JS call normalizes the default to false like Forge's
   * isSideSolid(pos, side) overload. */
  nmw_World.prototype.$isSideSolid = function ($pos, $side, $default) {
    if ($default === undefined) $default = false;
    if (!nmw_World_isBlockLoaded(this, $pos)) return $default;
    var $chunk = nmw_World_getChunkFromBlockCoords(this, $pos);
    if ($chunk === null || nmwc_Chunk_isEmpty($chunk)) return $default;
    var $state = nmw_World_getBlockState(this, $pos);
    if ($state && $state.$block && typeof $state.$block.$isSideSolid === 'function')
      return !!$state.$block.$isSideSolid($state, this, $pos, $side);
    return $default;
  };
  /* IBlockProperties.isSideSolid on the state (BlockStateContainer.patch):
   * the implementation forwards straight to the block it wraps. */
  nmbs_BlockStateContainer$StateImplementation.prototype.$isSideSolid = function ($world, $pos, $side) {
    if (this.$block && typeof this.$block.$isSideSolid === 'function')
      return !!this.$block.$isSideSolid(this, $world, $pos, $side);
    return false;
  };

  /* batch21: the decoded Entity/World ICapabilityProvider methods (Forge's
   * Entity/World capability patches). Every query routes through the client
   * bridge so the runtime can post AttachCapabilitiesEvent lazily — its
   * WeakMap caches one dispatcher per target, matching Forge's gather-once
   * ctor behaviour — and a bridge-less build answers with Forge's null
   * capability branch (false / null) instead of throwing. */
  function forgejsPayloadCapHas(target, hint, cap, side) {
    var bridge = typeof forgejsEntityBridge === 'function' ? forgejsEntityBridge() : null;
    return bridge ? !!bridge.capabilityHas(target, hint, cap, side) : false;
  }
  function forgejsPayloadCapGet(target, hint, cap, side) {
    var bridge = typeof forgejsEntityBridge === 'function' ? forgejsEntityBridge() : null;
    return bridge ? bridge.capabilityGet(target, hint, cap, side) : null;
  }
  nme_Entity.prototype.$hasCapability = function (capability, side) {
    return forgejsPayloadCapHas(this, 'net.minecraft.entity.Entity', capability, side);
  };
  nme_Entity.prototype.$getCapability = function (capability, side) {
    return forgejsPayloadCapGet(this, 'net.minecraft.entity.Entity', capability, side);
  };
  /* Forge's Entity.getEntityData(): lazily materialises the ForgeData tag
   * compound that readFromNBT/writeToNBTOptional persist. */
  nme_Entity.prototype.$getEntityData = function () {
    if (this.$customEntityData === undefined || this.$customEntityData === null)
      this.$customEntityData = nmn_NBTTagCompound__init_0();
    return this.$customEntityData;
  };
  nmw_World.prototype.$hasCapability = function (capability, side) {
    return forgejsPayloadCapHas(this, 'net.minecraft.world.World', capability, side);
  };
  nmw_World.prototype.$getCapability = function (capability, side) {
    return forgejsPayloadCapGet(this, 'net.minecraft.world.World', capability, side);
  };
  /* Forge's World.initCapabilities(): the runtime attaches world caps at the
   * Load phase; this explicit hook (which subclass ctors may call through)
   * triggers the same cached gather on demand. */
  nmw_World.prototype.$initCapabilities = function () {
    var bridge = typeof forgejsEntityBridge === 'function' ? forgejsEntityBridge() : null;
    if (bridge) bridge.capabilityAttach(this, 'net.minecraft.world.World');
  };
  /* Forge's perWorldStorage: a MapStorage over a null save handler, created
   * once, for WorldSavedData a mod keeps on the dimension itself. */
  nmw_World.prototype.$getPerWorldStorage = function () {
    if (this.$perWorldStorage === undefined || this.$perWorldStorage === null)
      this.$perWorldStorage = nmws_MapStorage__init_0(null);
    return this.$perWorldStorage;
  };

  /* batch22: IShearable - the vanilla blocks and entities Forge marks
   * shearable (BlockLeaves/TallGrass/Vine/DeadBush/DoublePlant/Web, Sheep/
   * Mooshroom/Snowman). onSheared only computes and returns the drop list;
   * spawning stays with the caller (the item-side shear path), exactly as
   * Forge's contract reads. Every call here is plain, non-suspending work:
   * state reads, list building, flag setters. Forge also plays a shear sound
   * from onSheared - skipped as cosmetic. */
  function forgejsShearList() { return ju_ArrayList__init_(); }
  function forgejsShearStack(block, count, meta) {
    var stack = new nmi_ItemStack;
    nmi_ItemStack__init_8(stack, block, count, meta);
    return stack;
  }
  nmb_BlockLeaves.prototype.$isShearable = function () { return true; };
  nmb_BlockTallGrass.prototype.$isShearable = function () { return true; };
  nmb_BlockTallGrass.prototype.$onSheared = function (item, world, pos, fortune) {
    var list = forgejsShearList();
    var state = world.$getBlockState(pos);
    var type = state ? nmbs_BlockStateContainer$StateImplementation_getValue(state, nmb_BlockTallGrass_TYPE) : null;
    ju_ArrayList_add(list, forgejsShearStack(nmi_Blocks_TALLGRASS, 1, type && type.$meta5 !== undefined ? type.$meta5 : 0));
    return list;
  };
  nmb_BlockVine.prototype.$isShearable = function () { return true; };
  nmb_BlockVine.prototype.$onSheared = function () {
    var list = forgejsShearList();
    ju_ArrayList_add(list, forgejsShearStack(this, 1, 0));
    return list;
  };
  nmb_BlockDeadBush.prototype.$isShearable = function () { return true; };
  nmb_BlockDeadBush.prototype.$onSheared = function () {
    var list = forgejsShearList();
    ju_ArrayList_add(list, forgejsShearStack(nmi_Blocks_DEADBUSH, 1, 0));
    return list;
  };
  nmb_BlockWeb.prototype.$isShearable = function () { return true; };
  nmb_BlockWeb.prototype.$onSheared = function () {
    var list = forgejsShearList();
    ju_ArrayList_add(list, forgejsShearStack(this, 1, 0));
    return list;
  };
  nmb_BlockDoublePlant.prototype.$isShearable = function (item, world, pos) {
    var state = world.$getBlockState(pos);
    if (!state) return false;
    var half = nmbs_BlockStateContainer$StateImplementation_getValue(state, nmb_BlockDoublePlant_HALF);
    if (half !== nmb_BlockDoublePlant$EnumBlockHalf_LOWER) return false;
    var type = nmbs_BlockStateContainer$StateImplementation_getValue(state, nmb_BlockDoublePlant_VARIANT);
    return type === nmb_BlockDoublePlant$EnumPlantType_FERN || type === nmb_BlockDoublePlant$EnumPlantType_GRASS;
  };
  nmb_BlockDoublePlant.prototype.$onSheared = function (item, world, pos, fortune) {
    var list = forgejsShearList();
    var state = world.$getBlockState(pos);
    var type = state ? nmbs_BlockStateContainer$StateImplementation_getValue(state, nmb_BlockDoublePlant_VARIANT) : null;
    if (type === nmb_BlockDoublePlant$EnumPlantType_FERN || type === nmb_BlockDoublePlant$EnumPlantType_GRASS)
      ju_ArrayList_add(list, forgejsShearStack(nmi_Blocks_TALLGRASS, 2,
        type === nmb_BlockDoublePlant$EnumPlantType_FERN
          ? nmb_BlockTallGrass$EnumType_FERN.$meta5 : nmb_BlockTallGrass$EnumType_GRASS.$meta5));
    return list;
  };
  nmep_EntitySheep.prototype.$isShearable = function () {
    return !nmep_EntitySheep_getSheared(this) && !nme_EntityAgeable_isChild(this);
  };
  nmep_EntitySheep.prototype.$onSheared = function (item, world, pos, fortune) {
    nmep_EntitySheep_setSheared(this, true);
    var rand = this.$rand || (world && world.$rand);
    var count = 1 + (rand ? nle_EaglercraftRandom_nextInt(rand, 3) : 1);
    var list = forgejsShearList();
    var color = nmep_EntitySheep_getFleeceColor(this);
    var meta = color && color.$meta !== undefined ? color.$meta : 0;
    for (var i = 0; i < count; i++)
      ju_ArrayList_add(list, forgejsShearStack(nmi_Blocks_WOOL, 1, meta));
    return list;
  };
  nmep_EntityMooshroom.prototype.$isShearable = function () {
    return nme_EntityAgeable_getGrowingAge(this) >= 0;
  };
  nmep_EntityMooshroom.prototype.$onSheared = function (item, world, pos, fortune) {
    /* Forge turns the mooshroom into a cow plus five red mushrooms. The cow
     * spawn suspends (EntityJoinWorldEvent), so stage the flow on the entity:
     * a caller that re-enters after the suspend resumes at the spawn instead
     * of re-running setDead/cow construction. */
    var st = this.$shearState;
    if (!st || st.k !== 'mooshroom') st = this.$shearState = { k: 'mooshroom', stage: 0 };
    if (st.stage === 0) {
      nme_Entity_setDead(this);
      st.cow = new nmep_EntityCow;
      nmep_EntityCow__init_0(st.cow, world);
      if ($rt_suspending()) return forgejsShearList();
      if (typeof st.cow.$setPositionAndRotation === 'function')
        st.cow.$setPositionAndRotation(this.$posX, this.$posY, this.$posZ, this.$rotationYaw, this.$rotationPitch);
      if (typeof st.cow.$setHealth === 'function' && typeof this.$getHealth === 'function')
        st.cow.$setHealth(this.$getHealth());
      st.cow.$renderYawOffset = this.$renderYawOffset;
      if (typeof st.cow.$hasCustomName === 'function' && st.cow.$hasCustomName() && typeof this.$getCustomNameTag === 'function')
        st.cow.$setCustomNameTag(this.$getCustomNameTag());
      st.stage = 2;
    }
    if (st.stage === 2) {
      world.$spawnEntityInWorld(st.cow);
      if ($rt_suspending()) return forgejsShearList();
      st.stage = 3;
    }
    if (st.stage === 3) {
      st.list = forgejsShearList();
      for (var i = 0; i < 5; i++)
        ju_ArrayList_add(st.list, forgejsShearStack(nmi_Blocks_RED_MUSHROOM , 1, 0));
      st.stage = 4;
    }
    this.$shearState = null;
    return st.list;
  };
  nmem_EntitySnowman.prototype.$isShearable = function () {
    return !!nmem_EntitySnowman_isPumpkinEquipped(this);
  };
  nmem_EntitySnowman.prototype.$onSheared = function () {
    nmem_EntitySnowman_setPumpkinEquipped(this, false);
    return forgejsShearList();
  };

  /* batch23: EntityMinecart.getComparatorLevel (Forge EntityMinecart.java.patch
   * :485) - the base answer is -1 so the detector rail falls through to the
   * vanilla command-block/inventory paths; a mod cart overrides it to expose a
   * comparator level. Non-suspending by contract (pure int read). */
  nmei_EntityMinecart.prototype.$getComparatorLevel = function () { return -1; };

  /* batch24: ITeleporter surface. Teleporter.placeEntity (Forge
   * Teleporter.java.patch :431) routes players to the player-specific
   * placement and everything else to the generic one - the decoded Teleporter
   * merged both bodies into placeInExistingPortal (the only placement fn it
   * ships), so both branches run that; a jar teleporter overrides placeEntity
   * and keeps the split. isVanilla answers true for the payload Teleporter so
   * changeDimension's vanilla hardcodes keep firing; jar ITeleporter
   * implementations inherit the interface default (getClass() == Teleporter
   * class) on their own side. Placement suspends (portal block writes), so
   * call sites must carry a suspend check. */
  nmw_Teleporter.prototype.$placeEntity = function (world, entity, yaw) {
    nmw_Teleporter_placeInExistingPortal(this, entity, yaw);
  };
  nmw_Teleporter.prototype.$isVanilla = function () { return true; };
  /* Forge's WorldProvider.getMovementFactor (WorldProvider.java.patch :112):
   * overworld 1, nether 8 - the changeDimension coordinate scaling multiplies
   * by origin/destination. Pure double read, non-suspending. */
  nmw_WorldProvider.prototype.$getMovementFactor = function () { return 1.0; };
  nmw_WorldProviderHell.prototype.$getMovementFactor = function () { return 8.0; };

  /* batch25: DimensionType.shouldLoadSpawn/setLoadSpawn (Forge
   * DimensionType.java.patch :23/:80). The flag defaults the way Forge's ctor
   * sets it - only dimension 0 loads spawn - and lives in $loadSpawnFlag so
   * it never collides with the method name. setLoadSpawn returns this, per
   * the interface. Pure field reads/writes, non-suspending. */
  nmw_DimensionType.prototype.$shouldLoadSpawn = function () {
    if (this.$loadSpawnFlag === undefined) {
      var id = typeof this.$getId === 'function' ? this.$getId() : -1;
      this.$loadSpawnFlag = id === 0;
    }
    return !!this.$loadSpawnFlag;
  };
  nmw_DimensionType.prototype.$setLoadSpawn = function (value) {
    this.$loadSpawnFlag = !!value;
    return this;
  };
  /* WorldProviderSurface.canCoordinateBeSpawn (Forge
   * WorldProviderSurface.java.patch :12): the decoded Surface inherits the
   * base biome/grass check (its vanilla !canSeeCoordinates override was never
   * decoded), and Forge's addition is the shouldLoadSpawn escape hatch -
   * which with the default flag (true on the overworld) is a no-op, so spawn
   * finding behaves exactly as it did before. The base check can suspend on
   * biome reads; a suspend propagates as a throwaway 0 that the caller's own
   * suspend check discards before re-entering. */
  nmw_WorldProviderSurface.prototype.$canCoordinateBeSpawn = function (x, z) {
    var type = typeof this.$getDimensionType === 'function' ? this.$getDimensionType() : null;
    if (type && typeof type.$shouldLoadSpawn === 'function' && !type.$shouldLoadSpawn()) return 1;
    var result = nmw_WorldProvider_canCoordinateBeSpawn(this, x, z);
    if ($rt_suspending()) return 0;
    return result;
  };
  /* Forge Block.removedByPlayer (Block.java.patch): onBlockHarvested first,
   * then destroy the block without drops - the payload's inlined PIM remove
   * used onBlockHarvested + setBlockToAir directly, which this preserves.
   * willHarvest only matters to overrides; the default ignores it. The call
   * site in tryHarvestBlock suspends on this, so payload calls may suspend. */
  /* Forge PlayerInteractionManager.getBlockReachDistance / setBlockReachDistance
   * (PlayerInteractionManager.java.patch @@453). The payload stripped the
   * EntityPlayer REACH_DISTANCE attribute, so the value lives on the manager
   * instance with vanilla's 5.0 default; attribute modifiers cannot apply
   * (noted deviation). */
  if (typeof nmsm_PlayerInteractionManager === 'function' && nmsm_PlayerInteractionManager.prototype) {
    nmsm_PlayerInteractionManager.prototype.$getBlockReachDistance = function () {
      return typeof this.$blockReachDistance === 'number' ? this.$blockReachDistance : 5.0;
    };
    nmsm_PlayerInteractionManager.prototype.$setBlockReachDistance = function (distance) {
      this.$blockReachDistance = distance;
    };
  }
  if (typeof nmb_Block === 'function' && nmb_Block.prototype) {
    /* Forge Block.isAir (Block.java.patch): state.getMaterial() == Material.AIR.
     * Sync body (getMaterial is a plain field read) so call sites may use it
     * inside guards or straight-line code; returns 1/0 for the payload's int. */
    nmb_Block.prototype.$isAir = function (state, world, pos) {
      try {
        nmbm_Material_$callClinit();
        if ($rt_suspending()) return 0;
        var s = state && state.$block ? state : this;
        if (!s || !s.$block) return 0;
        return s.$block.$blockMaterial === nmbm_Material_AIR ? 1 : 0;
      } catch (e) { return 0; }
    };
    /* Forge Block.isStickyBlock (Block.java.patch): default = slime block;
     * blocks override it. Payload has no isStickyBlock of its own, so the
     * TileEntityPiston slime special-case reads through this shim. */
    nmb_Block.prototype.$isStickyBlock = function (state) {
      try {
        var s = (state && state.$block) ? state : this;
        return (s && s.$block === nmi_Blocks_SLIME_BLOCK) ? 1 : 0;
      } catch (e) { return 0; }
    };

    /* Forge EntityMinecart additions (EntityMinecart.java.patch FORGE START):
     * default-valued so payload behavior is unchanged until a mod overrides. */
    nmei_EntityMinecart.prototype.$getCollisionHandler = function () { return null; };
    nmei_EntityMinecart.prototype.$canBeRidden = function () {
      /* getType is virtual and TeaVM-suffixed to $getType0; the standalone
       * nmei_EntityMinecart_getType exists only in a name table, never as a
       * function, so calling it throws ReferenceError on the first cart tick. */
      return this.$getType0() === nmei_EntityMinecart$Type_RIDEABLE;
    };
    nmei_EntityMinecart.prototype.$isPoweredCart = function () {
      return this.$getType0() === nmei_EntityMinecart$Type_FURNACE;
    };
    nmei_EntityMinecart.prototype.$shouldDoRailFunctions = function () { return 1; };
    nmei_EntityMinecart.prototype.$getMaxSpeedAirLateral = function () {
      return nmei_EntityMinecart_getMaximumSpeed(this);
    };
    nmei_EntityMinecart.prototype.$getMaxSpeedAirVertical = function () { return 0; };
    /* Forge EntityMinecart.getDragAir: instance dragAir over the vanilla air
     * drag literal; a mod-installed $dragAir field is honored, else default. */
    nmei_EntityMinecart.prototype.$getDragAir = function () {
      return typeof this.$dragAir === 'number' ? this.$dragAir : 0.94999998807907104;
    };
    nmb_BlockRailBase.prototype.$onMinecartPass = function (world, cart, pos) {};
    nmb_Block.prototype.$removedByPlayer = function (state, world, pos, player, willHarvest) {
      if (typeof this.$onBlockHarvested === 'function')
        this.$onBlockHarvested(world, pos, state, player);
      return nmw_World_setBlockToAir(world, pos);
    };
    /* Forge Block.canHarvestBlock(world, pos, player) -> ForgeHooks.
     * The payload never decodes getHarvestTool, so tool is null and the hook
     * falls through to player.canHarvestBlock(state) after the material check
     * - exactly vanilla behaviour; a mod that sets harvest levels still wins
     * through the guarded $getHarvestLevel/$getHarvestLevel paths. */
    nmb_Block.prototype.$canHarvestBlock = function (state, world, pos, player) {
      try {
        var s = state;
        if (typeof this.$getActualState === 'function') {
          var actual = this.$getActualState(state, world, pos);
          if ($rt_suspending()) return 0;
          if (actual) s = actual;
        }
        var material = typeof nmbs_BlockStateContainer$StateImplementation_getMaterial === 'function'
          ? nmbs_BlockStateContainer$StateImplementation_getMaterial(s) : null;
        if (material && typeof material.$isToolNotRequired === 'function' && material.$isToolNotRequired())
          return 1;
        var held = nme_EntityLivingBase_getHeldItemMainhand(player);
        if ($rt_suspending()) return 0;
        var tool = typeof this.$getHarvestTool === 'function' ? this.$getHarvestTool(s) : null;
        var empty = typeof nmi_ItemStack_func_190926_b === 'function' && nmi_ItemStack_func_190926_b(held);
        if ($rt_suspending()) return 0;
        if (empty || tool == null)
          return nmep_EntityPlayer_canHarvestBlock(player, s) ? 1 : 0;
        var item = nmi_ItemStack_getItem(held);
        var toolLevel = -1;
        if (item && typeof item.$getHarvestLevel === 'function')
          toolLevel = item.$getHarvestLevel(held, tool, player, s);
        if ($rt_suspending()) return 0;
        if (toolLevel < 0)
          return nmep_EntityPlayer_canHarvestBlock(player, s) ? 1 : 0;
        var blockLevel = typeof this.$getHarvestLevel === 'function' ? this.$getHarvestLevel(s) : -1;
        if ($rt_suspending()) return 0;
        return toolLevel >= blockLevel ? 1 : 0;
      } catch (error) {
        /* worker has no window — guard or the catch handler itself becomes
         * the ReferenceError that kills the harvest on the server */
        var report = typeof window !== 'undefined' ? window.__forgejsRun : null;
        if (report) {
          report.worldEventErrors = report.worldEventErrors || {};
          report.worldEventErrors['Block.canHarvestBlock'] = String((error && error.message) || error);
        }
        try {
          return typeof nmep_EntityPlayer_canHarvestBlock === 'function' && nmep_EntityPlayer_canHarvestBlock(player, state) ? 1 : 0;
        } catch (ignored) {
          return 0;
        }
      }
    };
  }
  /* Forge Item.onBlockStartBreak: default false keeps the break; an item
   * (e.g. a mod's drill) returns true to veto it. tryHarvestBlock suspends
   * on the call, so payload methods inside may suspend. */
  if (typeof nmi_Item === 'function' && nmi_Item.prototype) {
    nmi_Item.prototype.$onBlockStartBreak = function (stack, pos, player) { return false; };
  }
  nmb_BlockRedstoneComparator.prototype.$getWeakChanges = function ($world, $pos) { return true; };
  nmb_BlockRedstoneComparator.prototype.$onNeighborChange = function ($world, $pos, $neighbor) {
    var $ptr, $tmp, $state, $state2;
    var $this = this;
    $ptr = 0;
    if ($rt_resuming()) {
      var $thread = $rt_nativeThread();
      $ptr = $thread.pop();$state2 = $thread.pop();$state = $thread.pop();$neighbor = $thread.pop();$pos = $thread.pop();$world = $thread.pop();$this = $thread.pop();
    }
    main: while (true) { switch ($ptr) {
    case 0:
      if ($pos.$y0 !== $neighbor.$y0)
        return;
      if (!($world instanceof nmw_World))
        return;
      if ($world.$isRemote)
        return;
      $ptr = 1;
    case 1:
      $tmp = nmw_World_getBlockState($world, $pos);
      if ($rt_suspending()) { break main; }
      $state = $tmp;
      $ptr = 2;
    case 2:
      $tmp = nmw_World_getBlockState($world, $neighbor);
      if ($rt_suspending()) { break main; }
      $state2 = $tmp;
      $ptr = 3;
    case 3:
      nmb_BlockRedstoneDiode_neighborChanged($this, $state, $world, $pos, $state2.$block, $neighbor);
      if ($rt_suspending()) { break main; }
      return;
    default: $rt_invalidPointer();
    }}
    $rt_nativeThread().push($this, $world, $pos, $neighbor, $state, $state2, $ptr);
  };
  }

  if (typeof window === 'undefined') {
    if (typeof self !== 'undefined' && self.__forgejsIntegratedWorker) {
      try {
        var serverBridge = self.forgejsClient = {
          lookup: function (name) { try { return eval(name); } catch (error) { return null; } },
          deobf: function () { return nleit_TeaVMRuntimeDeobfuscator_getAllClasses(); }
        };
        singleplayer(self, serverBridge, true);
      } catch (error) { self.console.error('[forgejs] integrated worker loading failed', error); }
    }
    installForgeServerShims();
    return;
  }

  /* ?forgejs=0 launches the client with none of this spliced code running.
   *
   * It exists for one question, the one a launch that stops on the splash screen
   * cannot answer from inside: is the hang this file at all? Every wrapper below is
   * on a client method, and a wrapper is the only way code in here can stop a launch.
   * One launch with the word off says yes or no, and says it without a new build. */
  try {
    var off = null;
    try {
      var params = new URLSearchParams(window.location.search);
      if (params.get('forgejs') === '0') off = '?forgejs=0';
    } catch (e1) { /* no URLSearchParams */ }
    /* ...and from storage, because the game does not run at an address you can edit:
     * the launcher evaluates it inside this document from a blob: URL, and a query
     * string appended to one of those is a file that does not exist. The origin is
     * still the site's, so one line in the launcher's console reaches every launch:
     *   localStorage.setItem('potato.forgejs', '0')   -> none of this runs
     *   localStorage.removeItem('potato.forgejs')     -> back to normal
     * One switch for connected textures alone, because that seam writes into the client's
     * own atlas: localStorage.setItem('potato.ctmpixels', '0') stops the writing and
     * leaves only the registration.
     */
    if (!off) {
      try {
        if (window.localStorage && window.localStorage.getItem('potato.forgejs') === '0') off = 'potato.forgejs=0';
      } catch (e2) { /* a blocked storage: the URL word still works */ }
    }
    if (off) {
      if (window.console) window.console.log('[forgejs] ' + off + ' — none of the page layer is running');
      return;
    }
  } catch (e0) { /* nothing to decide: run normally */ }

  /* This text is spliced into the client's own script, at the end of its
   * function body: an exception here would propagate out of the client's
   * startup and take the launch with it. So the whole epilogue is a
   * guarded block — a broken button must cost the button, not the game. */
  try {

  var B = window.forgejsBridge = window.forgejsBridge || {};
  B.v = 2;
  B.ok = false;
  B.error = null;
  B.state = { tries: 0, added: false, where: null, how: null, geometry: null, handler: null, clicks: 0, screens: 0, menuOpen: false, modsCount: 0, hooks: 0, when: null };
  try { B.state.modsCount = (window.__forgejsMods || []).length; } catch (e) { /* no list carried */ }

  function fail(where, e) {
    B.error = where + ': ' + (e && e.message ? e.message : String(e));
    if (window.console) window.console.warn('[forgejs] ' + B.error);
  }

  /* ---------- the client's own objects ---------- */

  /* READ THE FIELD. DO NOT CALL getMinecraft().
   *
   * TeaVM compiles a Java method that can suspend into a resumable function:
   * it checks $rt_resuming(), and when a class initializer it calls suspends it
   * does $rt_nativeThread().push($ptr) and returns, expecting the scheduler to
   * resume it. That push lands on whichever thread the runtime currently thinks
   * is running — the game's. Called from a setInterval callback, it therefore
   * corrupts the cooperative scheduler: the client's own pending class init is
   * never resumed, and the next log line dies on a null static
   * (java.util.Date.setTime on a null instance, inside Logger.log, at startup).
   *
   * In this build the instance is a plain static (nmc_Minecraft_theMinecraft),
   * so reading it costs nothing and cannot suspend. A getter is only called if
   * its source shows no scheduler machinery — a plain function in some other
   * build might be fine, this one is not. */
  function isResumable(fn) {
    try { return typeof fn === 'function' && String(fn).indexOf('$rt_resuming') >= 0; } catch (e) { return true; }
  }

  function mc() {
    try {
      if (typeof nmc_Minecraft_theMinecraft !== 'undefined' && nmc_Minecraft_theMinecraft) {
        return nmc_Minecraft_theMinecraft;
      }
    } catch (e) { /* empty */ }
    try {
      if (typeof nmc_Minecraft !== 'undefined' && nmc_Minecraft.$theMinecraft) return nmc_Minecraft.$theMinecraft;
    } catch (e) { /* empty */ }
    try {
      if (typeof nmc_Minecraft_getMinecraft === 'function' && !isResumable(nmc_Minecraft_getMinecraft)) {
        return nmc_Minecraft_getMinecraft();
      }
    } catch (e) { /* empty */ }
    return null;
  }

  /* Two names exist for every class: TeaVM's own function name (nmcg_GuiIngameMenu)
   * and the Java binary name in $meta.name (net.minecraft.client.gui.GuiIngameMenu).
   * Neither is the other, and the build decides which one is present, so a check
   * that compares against a single spelling is a check that silently never fires. */
  function tn(o) {
    try {
      if (!o) return '';
      var m = o.constructor && o.constructor.$meta;
      if (m && m.name) return m.name;
      return (o.constructor && o.constructor.name) || '';
    } catch (e) { return ''; }
  }

  function rawName(o) {
    try {
      if (!o) return '';
      return (o.constructor && o.constructor.name) || '';
    } catch (e) { return ''; }
  }

  function isPauseMenu(o) {
    var names = [tn(o), rawName(o)];
    for (var i = 0; i < names.length; i++) {
      if (!names[i]) continue;
      /* net.minecraft.client.gui.GuiIngameMenu, nmcg_GuiIngameMenu, GuiIngameMenu */
      if (/(^|[.\/])nmcg_GuiIngameMenu$/.test(names[i])) return true;
      if (/(^|[.\/])GuiIngameMenu$/.test(names[i])) return true;
    }
    return false;
  }

  /* The title screen is a screen like any other: same GuiScreen machinery, same
   * button list, so the same Mods button can live there. A launcher that only
   * appears once you are in a world is a launcher you cannot reach before it. */
  function isTitleScreen(o) {
    var names = [tn(o), rawName(o)];
    for (var i = 0; i < names.length; i++) {
      if (!names[i]) continue;
      if (/(^|[.\/])nmcg_GuiMainMenu$/.test(names[i])) return true;
      if (/(^|[.\/])GuiMainMenu$/.test(names[i])) return true;
    }
    return false;
  }

  /* java.lang.String is an object with $characters.data, not a JS string: the
   * v1 demo of this button crashed the client by assigning a JS string to
   * $displayString and letting FontRenderer.getStringWidth read .data off it. */
  function cstr(js, donor) {
    var dch = donor.$characters;
    if (!dch || !dch.data) throw new Error('donor is not a jl_String');
    var i, Ctor = Uint16Array;
    try { if (dch.data.constructor && dch.data.constructor !== Array) Ctor = dch.data.constructor; } catch (e) { /* Uint16Array */ }
    var buf = new Ctor(js.length);
    for (i = 0; i < js.length; i++) buf[i] = js.charCodeAt(i) & 0xFFFF;
    var ca = Object.create(Object.getPrototypeOf(dch));
    Object.keys(dch).forEach(function (k) { ca[k] = dch[k]; });
    ca.data = buf;
    var o = Object.create(Object.getPrototypeOf(donor));
    Object.keys(donor).forEach(function (k) { o[k] = donor[k]; });
    o.$characters = ca;
    o.$hashCode = 0;
    return o;
  }

  function arrOf(list) {
    return (list.$array1 && list.$array1.data) || list.$array1 || list.$array;
  }

  function overlaps(a, ax, ay, aw, ah) {
    return ax < (a.$xPosition2 | 0) + (a.$width19 | 0) && ax + aw > (a.$xPosition2 | 0)
        && ay < (a.$yPosition | 0) + (a.$height21 | 0) && ay + ah > (a.$yPosition | 0);
  }

  B.mc = mc;
  B.tn = tn;
  B.isPauseMenu = isPauseMenu;
  B.isTitleScreen = isTitleScreen;
  B.isResumable = isResumable;
  B.str = cstr;

  /* ---------- the button ---------- */

  var ID = 4244;

  /* $buttonList is a java.util.List, not a JS array with a push(). TeaVM keeps
   * it as a size field plus a backing array, and only some of its methods survive
   * compilation with arities that make sense from outside. Nothing about that is
   * guaranteed, so every route is tried and the one that worked is reported:
   * a silently failed append is the "nothing changed" launch all over again. */
  function appendButton(list, arr, n, b) {
    /* the compiled java.util.ArrayList, as the client calls it itself:
     * ju_ArrayList_add(list, item). It is a plain function in this scope. */
    var clientFns = [];
    try { if (typeof ju_ArrayList_add === 'function') clientFns.push(ju_ArrayList_add); } catch (e) { /* not this build */ }
    try { if (typeof jl_ArrayList_add === 'function') clientFns.push(jl_ArrayList_add); } catch (e) { /* not this build */ }
    for (var c = 0; c < clientFns.length; c++) {
      try {
        clientFns[c](list, b);
        var now = arrOf(list);
        if ((list.$size0 | 0) > n && now && now[n] === b) return 'ju_ArrayList_add';
      } catch (e) { /* fall through to the guesses below */ }
    }
    var names = ['add', 'add0', 'add1', 'add2', '$add', 'push'];
    var i, fn, bigger, wrap;
    for (i = 0; i < names.length; i++) {
      fn = list[names[i]];
      /* one argument only: the (index, element) overload would write over slot 0 */
      if (typeof fn === 'function' && fn.length === 1) {
        try {
          fn.call(list, b);
          if ((list.$size0 | 0) > n || (arrOf(list) || []).indexOf(b) >= 0) {
            return 'list.' + names[i];
          }
        } catch (e) { /* try the next route */ }
      }
    }
    /* TeaVM keeps object arrays as plain JS arrays, and those grow by
     * assignment whether or not the size field had spare capacity. No realm
     * check here: instanceof Array is false for anything from another
     * frame, so the test is whether the write took. */
    try {
      arr[n] = b;
      if (arr[n] === b) { list.$size0 = n + 1; return 'array slot ' + n; }
    } catch (e) { /* fall through */ }
    /* a typed backing array cannot hold objects: rebuild it one longer anyway,
     * so the append fails visibly rather than silently changing nothing */
    try {
      var Ctor = arr.constructor;
      if (!Array.isArray(arr) && typeof Ctor === 'function') {
        bigger = new Ctor(n + 1);
        for (i = 0; i < n; i++) bigger[i] = arr[i];
        bigger[n] = b;
        wrap = Object.create(Object.getPrototypeOf(list.$array1));
        Object.keys(list.$array1).forEach(function (k) { wrap[k] = list.$array1[k]; });
        wrap.data = bigger;
        list.$array1 = wrap;
        list.$size0 = n + 1;
        return 'grown backing array ' + n + '->' + (n + 1);
      }
    } catch (e) { /* fall through */ }
    return null;
  }

  function addButton(screen) {
    var list = screen.$buttonList;
    if (!list) return 'no button list';
    var arr = arrOf(list);
    var n = list.$size0 | 0;
    if (!arr || !n) return 'empty button list';

    for (var q = 0; q < n; q++) {
      if (arr[q] && arr[q].$id1 === ID) { B.state.added = true; return 'already there'; }
    }

    var donor = arr[0];
    if (!donor || !donor.$displayString || !donor.$displayString.$characters) return 'no donor button';

    var W = screen.$width7 | 0;
    var H = screen.$height10 | 0;
    if (!(W > 0 && H > 0)) {
      /* the screen's size fields are the ones this build uses; if a rebuild
       * renumbers them, the canvas is still the truth about the viewport */
      var cv = null;
      try { cv = window.document && window.document.querySelector ? window.document.querySelector('canvas') : null; } catch (e) { /* none */ }
      W = (cv && cv.width) || window.innerWidth || 854;
      H = (cv && cv.height) || window.innerHeight || 480;
      B.state.geometry = 'canvas';
    }
    var left = (W / 2 | 0) - 100;
    var right = (W / 2 | 0) + 2;
    var row = function (v) { return ((H / 4 | 0) + v) - 16; };

    /* Forge's own modoptions slot is the right half of the Options row, which
     * this client has already given to "Invite"; the row Forge frees for
     * "Open to LAN" (full width, above Options) is free unless the server-info
     * button is on. Same preference order as the ported menu, for the same
     * reason: two buttons in one cell means the earlier one wins the click. */
    var candidates = [
      { x: left, y: row(72), w: 200, h: 20, tag: 'forge-lan-row' },
      { x: right, y: row(96), w: 98, h: 20, tag: 'forge-modoptions' }
    ];

    /* Forge's own title-screen patch: a 200-wide row that has no sibling gets split
     * in two, and the mods button takes one half. That is *exactly* what Forge does
     * to the "Minecraft Realms" row, and it is why a modded 1.12.2 title screen has
     * "Mods" inside the menu instead of under it. The two top rows are the game
     * itself and are never split; a row that already has a sibling is left alone. */
    var split = null;
    if (isTitleScreen(screen)) {
      var topTwo = [];
      var k;
      for (k = 0; k < n; k++) {
        if (arr[k] && arr[k].$visible0) topTwo.push(arr[k].$yPosition | 0);
      }
      topTwo.sort(function (a, b) { return a - b; });
      var floor = topTwo.length > 1 ? topTwo[1] : -1;
      for (k = 0; k < n; k++) {
        var cand = arr[k];
        if (!cand || !cand.$visible0) continue;
        if ((cand.$width19 | 0) < 190) continue;
        var cy = cand.$yPosition | 0;
        if (cy <= floor) continue;
        var alone = true;
        for (var m = 0; m < n; m++) {
          var other = arr[m];
          if (!other || other === cand || !other.$visible0) continue;
          if (overlaps(other, 0, cy, W, cand.$height21 | 0)) { alone = false; break; }
        }
        if (alone) split = cand;          /* the last one: Credits, below the logo */
      }
      if (split) {
        split.$xPosition2 = right;        /* the client's button keeps the right half */
        split.$width19 = 98;
        candidates.unshift({ x: left, y: split.$yPosition | 0, w: 98, h: 20, tag: 'forge-split-row' });
      }
    }

    /* Where the last row ends, and where a half-width button sits, decide the rest.
     * A launcher may not cover what the client drew — on the title screen the logo
     * lives above the buttons, so "somewhere free near the top" is the logo. */
    var lowest = 0;
    var halfRows = [];
    var i;
    for (i = 0; i < n; i++) {
      var b0 = arr[i];
      if (!b0 || !b0.$visible0) continue;
      var by = b0.$yPosition | 0, bh = b0.$height21 | 0, bw = b0.$width19 | 0, bx = b0.$xPosition2 | 0;
      if (by + bh > lowest) lowest = by + bh;
      /* the right half of a row, like Forge's Realms slot: its left half is free */
      if (bw === 98 && bx === right) halfRows.push({ x: left, y: by, w: 98, h: 20, tag: 'half-row-partner' });
    }

    /* 1. the left half of a half-width row (the vanilla Forge "Mods" position) */
    for (i = 0; i < halfRows.length; i++) candidates.push(halfRows[i]);
    /* 2. a row of our own, under everything the client drew */
    if (lowest + 8 + 20 <= H - 2) {
      candidates.push({ x: left, y: lowest + 8, w: 200, h: 20, tag: 'below-the-menu' });
    }
    /* 3. and only then a search: the first column-aligned cell *below* the menu
     * with nothing in it. Off the edge is not an option. */
    (function () {
      var w = 98, h = 20, y1 = H - h - 4;
      var xs = [right, left];
      for (var y = lowest + 8; y <= y1; y += 24) {
        for (var xi = 0; xi < xs.length; xi++) {
          var x = xs[xi], clash = false;
          for (var j = 0; j < n; j++) {
            if (arr[j] && arr[j].$visible0 && overlaps(arr[j], x, y, w, h)) { clash = true; break; }
          }
          if (!clash && x + w <= W) { candidates.push({ x: x, y: y, w: w, h: h, tag: 'free-cell' }); return; }
        }
      }
    })();

    var pick = null;
    for (var ci = 0; ci < candidates.length && !pick; ci++) {
      var c = candidates[ci];
      if (c.x < 0 || c.y < 0 || c.x + c.w > W || c.y + c.h > H) continue;   /* off the menu */
      var clash = null;
      for (var i = 0; i < n; i++) {
        if (arr[i] && arr[i].$visible0 && overlaps(arr[i], c.x, c.y, c.w, c.h)) { clash = arr[i]; break; }
      }
      if (!clash) pick = c;
      else if (window.console) {
        window.console.log('[forgejs] slot ' + c.tag + ' is taken by id ' + clash.$id1);
      }
    }
    if (!pick) return 'every slot is occupied';

    var b = Object.create(Object.getPrototypeOf(donor));
    Object.keys(donor).forEach(function (k) { b[k] = donor[k]; });
    b.$id1 = ID;
    b.$displayString = cstr('Mods', donor.$displayString);
    b.$leftIcon = null;
    b.$rightIcon = null;
    b.$leftIconAspect = 0;
    b.$rightIconAspect = 0;
    b.$enabled1 = 1;
    b.$visible0 = 1;
    b.$hovered = 0;
    b.$xPosition2 = pick.x;
    b.$yPosition = pick.y;
    b.$width19 = pick.w;
    b.$height21 = pick.h;

    var how = appendButton(list, arr, n, b);
    if (!how) return 'could not append';
    B.state.how = how;

    /* GuiScreen.mouseClicked dispatches as $this.$actionPerformed(button) —
     * TeaVM's wrapped Java method. Patching actionPerformed (no $) on this
     * object does nothing at all: that property is not the one being called. */
    var key = (typeof screen.$actionPerformed === 'function') ? '$actionPerformed' : 'actionPerformed';
    var origAction = screen[key];
    screen[key] = function (btn) {
      if (btn && btn.$id1 === ID) {
        B.state.clicks++;
        var opened = false;
        try {
          opened = !!(window.forgejsClient && window.forgejsClient.openModsScreen && window.forgejsClient.openModsScreen(screen));
        } catch (e) { fail('open native mod list', e); }
        B.state.menuOpen = !!opened;
        if (window.console) {
          window.console.log('%c[forgejs] Mods clicked — ' + (opened
            ? 'native GuiModList queued' : 'native mod list unavailable'), 'color:#29c;font-weight:bold');
        }
        return;
      }
      if (window.console) window.console.log('[forgejs] click id=' + (btn && btn.$id1));
      return origAction ? origAction.call(this, btn) : undefined;
    };

    B.state.added = true;
    B.state.where = pick.tag;
    B.state.handler = key;
    if (window.console) {
      window.console.log('%c[forgejs] Mods button added into ' + pick.tag
        + ' at ' + pick.x + ',' + pick.y + ' (' + W + 'x' + H + ', ' + how + ')',
        'color:#29c;font-weight:bold');
    }
    return 'added';
  }

  /* ---------- wait for the pause menu ---------- */

  var timer = setInterval(function () {
    B.state.tries++;
    var m = mc();
    if (!m) {
      if (B.state.tries === 40) fail('client', new Error('Minecraft instance not found'));
      return;
    }
    B.ok = true;
    var screen = m.$currentScreen;
    if (!screen) return;
    /* the pause menu and the title screen: the two places a person looks for a
     * mod list before they have a world open */
    if (!isPauseMenu(screen) && !isTitleScreen(screen)) return;
    B.state.screens++;
    try {
      var result = addButton(screen);
      /* Never stop watching. The client builds a fresh GuiIngameMenu every time
       * the pause menu opens (displayInGameMenu does new GuiIngameMenu), so a
       * one-shot install would give the button on the first pause and take it
       * away on every later one. Re-adding to a screen that already has it is a
       * no-op: addButton looks for the id first. */
      if (result !== 'added' && result !== 'already there' && B.state.tries % 20 === 0) {
        fail('menu', new Error(result));
      }
    } catch (e) {
      fail('menu', e);
    }
  }, 400);

  /* ---------- add it before the screen is drawn ----------
   *
   * The poll below is a repair path, not the install path. It can only notice a screen after the
   * client has built and painted it, so the button — and the row it splits on the title screen —
   * appears a moment after the menu does. That gap is the patch announcing itself.
   *
   * So the button is added from inside the screen's own initGui: the method the client calls to
   * build the button list, before the first frame that contains the screen. The two screens are
   * named because TeaVM dispatch reads the prototype, not a global name, and only these two are
   * ever given the button.
   *
   * initGui is a resumable function, so the wrapper does its work after the original has run and
   * swallows anything it throws: a button that cannot be added must cost the button.
   */
  /* Preserve the native Edit Profile (4) and Credits (14) slots. */
  function installFriendsButton(screen) {
    if (!isTitleScreen(screen) || !screen.$buttonList) return;
    var buttons = arrOf(screen.$buttonList);
    for (var j = 0; buttons && j < screen.$buttonList.$size0; j++) {
      var button = buttons[j];
      if (button && button.$id1 === 4) button.$displayString = cstr('Friends', button.$displayString);
      if (button && button.$id1 === 14) button.$displayString = cstr('Realms', button.$displayString);
    }
    if (screen.__potatoFriendsAction) return;
    var action = screen.$actionPerformed;
    if (typeof action !== 'function') return;
    screen.__potatoFriendsAction = true;
    screen.$actionPerformed = function (button) {
      if (button && (button.$id1 === 4 || button.$id1 === 14) && window.forgejsUI && window.forgejsUI.openOverlay) {
        window.forgejsUI.openOverlay(button.$id1 === 14 ? 'realms' : 'friends');
        return;
      }
      return action.apply(this, arguments);
    };
  }

  var INVITE_ID = 4245;
  function installInviteButton(screen) {
    if (!isPauseMenu(screen)) return;
    var list = screen.$buttonList, arr = list && arrOf(list);
    if (!arr || !list.$size0) return;
    var n = list.$size0, donor = arr[0], width = 94, x = (screen.$width7 | 0) - width - 6;
    var y = (screen.$height10 / 2 | 0) - 10;
    if (!donor || !donor.$displayString || x < 0 || y < 0) return;
    for (var i = 0; i < n; i++) {
      if (arr[i] && (arr[i].$id1 === INVITE_ID || (arr[i].$visible0 && overlaps(arr[i], x, y, width, 20)))) return;
    }
    var b = Object.create(Object.getPrototypeOf(donor));
    Object.keys(donor).forEach(function (key) { b[key] = donor[key]; });
    b.$id1 = INVITE_ID;
    b.$displayString = cstr('Invite Friends', donor.$displayString);
    b.$xPosition2 = x; b.$yPosition = y; b.$width19 = width; b.$height21 = 20;
    b.$leftIcon = b.$rightIcon = null; b.$visible0 = b.$enabled1 = 1; b.$hovered = 0;
    if (!appendButton(list, arr, n, b) || screen.__potatoInviteAction) return;
    var action = screen.$actionPerformed;
    screen.__potatoInviteAction = true;
    screen.$actionPerformed = function (button) {
      if (button && button.$id1 === INVITE_ID && window.forgejsUI) return void window.forgejsUI.openOverlay('invite');
      return action.apply(this, arguments);
    };
  }

  var WHITELIST_ID = 4246;
  var LAN_WHITELIST_KEY = 'potato.forgejs.lanWhitelist';
  var lanAllowed = null;
  var lanWhitelistHooked = false;
  function readLANWhitelist() {
    try {
      var value = JSON.parse(window.localStorage.getItem(LAN_WHITELIST_KEY) || 'null');
      if (value && Array.isArray(value.names)) return { enabled: value.enabled === true,
        names: value.names.filter(function (name) { return typeof name === 'string' && /^[A-Za-z0-9_]{1,16}$/.test(name); }).slice(0, 128) };
    } catch (e) { /* No valid saved configuration. */ }
    return { enabled: false, names: [] };
  }
  function writeLANWhitelist(enabled, names) {
    if (!Array.isArray(names) || names.length > 128 || names.some(function (name) {
      return typeof name !== 'string' || !/^[A-Za-z0-9_]{1,16}$/.test(name);
    })) return false;
    try { window.localStorage.setItem(LAN_WHITELIST_KEY, JSON.stringify({ enabled: enabled === true, names: names })); }
    catch (e) { return false; }
    var game = mc(), screen = game && game.$currentScreen;
    if (screen && screen.__potatoWhitelistButton) labelLANWhitelistButton(screen.__potatoWhitelistButton);
    return true;
  }
  function snapshotLANWhitelist() {
    var config = readLANWhitelist();
    lanAllowed = config.enabled ? new Set(config.names.map(function (name) { return name.toLowerCase(); })) : null;
  }
  function lanLoginName(data) {
    if (Object.prototype.toString.call(data) !== '[object ArrayBuffer]') return null;
    var bytes = new Uint8Array(data);
    // This build sends one uncompressed login frame: fragment flag 0, login-start id 0,
    // a VarInt-length ASCII username (at most 16), then the skin/profile payload.
    if (bytes.length < 4 || bytes[0] !== 0 || bytes[1] !== 0 || bytes[2] < 1 || bytes[2] > 16 || bytes.length < 3 + bytes[2]) return null;
    var name = '';
    for (var i = 0; i < bytes[2]; i++) name += String.fromCharCode(bytes[3 + i]);
    return /^[A-Za-z0-9_]{1,16}$/.test(name) ? name.toLowerCase() : null;
  }
  function rejectLANLogin(peer) {
    var channel = peer && peer.$dataChannel0;
    if (!channel || channel.readyState !== 'open') return;
    // Native uncompressed LOGIN Disconnect packet (frame flag 0, packet id 0).
    var reason = JSON.stringify({ text: 'You are not white-listed on this server!' });
    var packet = new Uint8Array(3 + reason.length);
    packet[2] = reason.length;
    for (var i = 0; i < reason.length; i++) packet[3 + i] = reason.charCodeAt(i);
    try { channel.send(packet.buffer); } catch (e) { /* Still close the peer. */ }
    setTimeout(function () { try { channel.close(); } catch (e) { /* Already closed. */ } }, 500);
  }
  function installLANWhitelist() {
    var admitted = new WeakMap();
    // The receive event is common to the worker's fast IPC path and the buffered
    // LAN peer path. Guard before either can deliver a login to the server.
    lanWhitelistHooked = C.wrapMethod('nlei_PlatformWebRTC$LANPeer$lambda$new$4$lambda$_12_1', '$handleEvent$exported$0', function (original) {
      return function (event) {
        if (!$rt_resuming()) {
          var peer = this.$_096;
          if (peer) {
            if (admitted.get(peer) === false) return;
            if (lanAllowed && !admitted.has(peer)) {
              var name = lanLoginName(event && event.data);
              var allowed = name !== null && lanAllowed.has(name);
              admitted.set(peer, allowed);
              if (!allowed) { rejectLANLogin(peer); return; }
            }
          }
        }
        return original.apply(this, arguments);
      };
    }) === 'wrapped';
    if (lanWhitelistHooked) {
      C.readLANWhitelist = readLANWhitelist;
      C.writeLANWhitelist = writeLANWhitelist;
    }
  }
  function labelLANWhitelistButton(button) {
    var config = readLANWhitelist();
    button.$displayString = cstr(config.enabled ? 'Whitelist: ON (' + config.names.length + ')' : 'Whitelist: OFF', button.$displayString);
  }
  function installWhitelistButton(screen) {
    if (!lanWhitelistHooked) return;
    var list = screen.$buttonList, hidden = screen.$buttonHiddenToggle;
    var buttons = list && arrOf(list);
    if (!hidden || !buttons) return;
    for (var i = 0; i < list.$size0; i++) if (buttons[i] && buttons[i].$id1 === WHITELIST_ID) return;
    var b = Object.create(Object.getPrototypeOf(hidden));
    Object.keys(hidden).forEach(function (key) { b[key] = hidden[key]; });
    var center = screen.$width7 / 2 | 0;
    b.$id1 = WHITELIST_ID;
    labelLANWhitelistButton(b);
    hidden.$xPosition2 = center - 150;
    b.$xPosition2 = center + 5;
    if (!appendButton(list, buttons, list.$size0, b)) { hidden.$xPosition2 = center - 75; return; }
    screen.__potatoWhitelistButton = b;
    if (screen.__potatoWhitelistAction) return;
    var action = screen.$actionPerformed;
    screen.__potatoWhitelistAction = true;
    screen.$actionPerformed = function (button) {
      if (button && button.$id1 === WHITELIST_ID && window.forgejsUI) return void window.forgejsUI.openOverlay('whitelist');
      return action.apply(this, arguments);
    };
  }

  function installFriendConnection() {
    var lanHidden = true;
    C.wrap('nlesl_LANServerController_shareToLAN', function (original) {
      return function (progress, name, hidden) {
        if (!$rt_resuming()) { lanHidden = !!hidden; snapshotLANWhitelist(); }
        return original.apply(this, arguments);
      };
    });
    C.friendLAN = function () {
      var m = mc(), relay = nlesl_LANServerController_lanRelaySocket;
      var code = nlesl_LANServerController_currentCode;
      if (!m || !m.$world || !m.$player || !relay || relay.$failed || !code) return null;
      var socket = relay.$sock && relay.$sock.$sock1;
      if (!socket || socket.readyState !== 1 || !relay.$uri) return null;
      return { endpoint: $rt_ustr(relay.$uri), code: $rt_ustr(code), hidden: lanHidden };
    };
    C.friendServer = function () {
      var m = mc();
      var server = m && m.$currentServerData;
      var handler = m && m.$world && m.$player && m.$player.$connection;
      var network = handler && handler.$netManager0;
      // ServerData is menu metadata. The active PLAY socket is the source of truth.
      // A server's cookie preference is not part of its URL and is never shared.
      if (!server || server.$hideAddress0 || !handler || handler.$isIntegratedServer
          || !(network instanceof nles_WebSocketNetworkManager)) return null;
      var socket = network.$webSocketClient && network.$webSocketClient.$sock1;
      return socket && socket.readyState === 1 && typeof socket.url === 'string' ? socket.url : null;
    };
    var pending = null;
    function finish(task, ok) {
      pending = null;
      task.resolve(ok);
    }
    function connectOnTick(task) {
      if (task.code) {
        if (!task.lan) task.lan = new nlesg_GuiScreenLANConnecting;
        if (task.phase === 0) {
          nmcg_GuiScreen__init_(task.lan);
          if ($rt_suspending()) return;
          task.lan.$parent5 = task.parent;
          task.lan.$code1 = $rt_str(task.code);
          task.lan.$relay = nlesr_RelayServer__init_2($rt_str(task.endpoint), $rt_str('Friend relay'), 0);
          task.phase = 1;
        }
        nmc_Minecraft_displayGuiScreen(task.game, task.lan);
        if (!$rt_suspending()) finish(task, task.game.$currentScreen === task.lan);
        return;
      }
      if (task.phase === 0) {
        if (!task.multiplayer) task.multiplayer = new nmcg_GuiMultiplayer;
        nmcg_GuiMultiplayer__init_(task.multiplayer, task.parent);
        if ($rt_suspending()) return;
        task.multiplayer.$mc1 = task.game;
        task.phase = 1;
      }
      if (task.phase === 1) {
        if (!task.server) task.server = new nmcm_ServerData;
        nmcm_ServerData__init_(task.server, $rt_str('Friend server'), $rt_str(task.endpoint), 0);
        if ($rt_suspending()) return;
        task.server.$enableCookies = 0;
        task.phase = 2;
      }
      nmcg_GuiMultiplayer_connectToServer(task.multiplayer, task.server);
      if (!$rt_suspending()) finish(task, task.game.$currentScreen !== task.parent);
    }
    // The compiled runTick caller already suspends/resumes around this virtual method.
    // Starting a separate TeaVM thread can collide with the single VSync waiter.
    var hooked = C.wrapMethod('nmcg_GuiMainMenu', '$updateScreen', function (original) {
      return function () {
        var task = pending;
        var thread = $rt_nativeThread();
        if (!task || !thread || this !== task.parent || (task.thread && task.thread !== thread)
            || (!task.thread && $rt_resuming())) return original.apply(this, arguments);
        if (!task.thread) {
          clearTimeout(task.timeout);
          task.thread = thread;
        }
        try { connectOnTick(task); }
        catch (e) { finish(task, false); fail('connect to friend', e); }
      };
    }) === 'wrapped';
    C.canJoinFriend = function () {
      var m = mc();
      return hooked && !pending && !!m && isTitleScreen(m.$currentScreen);
    };
    C.joinFriend = function (endpoint, code) {
      if (!C.canJoinFriend()) return Promise.resolve(false);
      var m = mc();
      return new Promise(function (resolve) {
        var task = pending = { game: m, parent: m.$currentScreen, endpoint: endpoint, code: code, phase: 0, resolve: resolve };
        task.timeout = setTimeout(function () {
          if (pending === task && !task.thread) finish(task, false);
        }, 5000);
      });
    };
  }

  // Run native world IO on Minecraft's existing resumable tick thread. The
  // worker acknowledgements are consumed by normal intervening ticks.
  function installCrispWorldQueue() {
    var task = null, local = null;
    function complete(value) {
      var done = task; task = null; clearTimeout(done.timer); done.resolve(value);
    }
    function perform(t, game) {
      var state = nles_SingleplayerServerController_statusState;
      switch (t.phase) {
        case 'returnTitle':
          nmcg_GuiMainMenu__init_(t.title);
          if (!$rt_suspending()) t.phase = 'displayTitle';
          return true;
        case 'displayTitle':
          nmc_Minecraft_displayGuiScreen(game, t.title);
          if (!$rt_suspending()) complete(isTitleScreen(game.$currentScreen));
          return true;
        case 'worker':
          if (state === -2 || t.invoking) {
            nles_SingleplayerServerController_startIntegratedServerWorker(0);
            if ($rt_suspending()) return true;
            return true;
          }
          if (state !== 0) return false;
          t.phase = t.bytes ? 'import' : 'gameType';
          return false;
        case 'import':
          if (!t.packet) {
            t.packet = new nlesi_IPCPacket07ImportWorld;
            t.packet.$worldName1 = t.folder;
            t.packet.$worldData = $rt_createByteArray(t.bytes.byteLength);
            t.packet.$worldData.data.set(t.bytes);
            t.packet.$worldFormat = 0;
            t.packet.$gameRules = 0;
            t.bytes = null;
            nles_SingleplayerServerController_callFailed = 0;
            nles_SingleplayerServerController_statusState = 12;
          }
          nles_SingleplayerServerController_sendIPCPacket(t.packet);
          if (!$rt_suspending()) t.phase = 'imported';
          return true;
        case 'imported':
          if (state !== 0) return false;
          if (nles_SingleplayerServerController_callFailed) complete(null);
          else t.phase = 'launch';
          return false;
        case 'gameType':
          nmw_GameType_$callClinit();
          if (!$rt_suspending()) t.phase = 'worldType';
          return true;
        case 'worldType':
          nmw_WorldType_$callClinit();
          if (!$rt_suspending()) t.phase = 'settings';
          return true;
        case 'settings':
          if (!t.settings) t.settings = new nmw_WorldSettings;
          nmw_WorldSettings__init_(t.settings, t.seed, nmw_GameType_SURVIVAL, 1, 0, nmw_WorldType_DEFAULT);
          if (!$rt_suspending()) t.phase = 'launch';
          return true;
        case 'launch':
          nmc_Minecraft_launchIntegratedServer(game, t.folder, t.label, t.settings);
          if (!$rt_suspending()) t.phase = 'world';
          return true;
        case 'world':
          if (!game.$world || !game.$player || !game.$player.$connection || !game.$player.$connection.$isIntegratedServer || game.$currentScreen) return false;
          local = { game: game, id: t.id, folder: t.folder };
          t.phase = 'lanInit';
          return false;
        case 'lanInit':
          if (!t.lanScreen) t.lanScreen = new nlesg_GuiShareToLan;
          nmcg_GuiScreen__init_(t.lanScreen);
          if (!$rt_suspending()) {
            t.lanScreen.$mc1 = game;
            t.lanScreen.$codeTextField = { $text1: t.label };
            t.lanScreen.$gameMode = $rt_str('survival');
            t.lanScreen.$hiddenToggle = 1;
            t.phase = 'lan';
          }
          return true;
        case 'lan':
          nlesg_GuiShareToLan_actionPerformed(t.lanScreen, t.start);
          if (!$rt_suspending()) complete({ hosted: true, lan: C.friendLAN() });
          return true;
        case 'quit':
          if (!t.pause) { t.pause = new nmcg_GuiIngameMenu; t.pause.$mc1 = game; }
          nmcg_GuiIngameMenu_actionPerformed(t.pause, t.quit);
          if (!$rt_suspending()) t.phase = 'saved';
          return true;
        case 'saved':
          if (state !== 0 || game.$world || !isTitleScreen(game.$currentScreen)) return false;
          nles_SingleplayerServerController_exportResponse = null;
          nles_SingleplayerServerController_callFailed = 0;
          t.phase = 'export';
          return false;
        case 'export':
          nles_SingleplayerServerController_exportWorld(t.folder, 1);
          if (!$rt_suspending()) t.phase = 'archive';
          return true;
        case 'archive':
          if (state !== 0) return false;
          var archive = nles_SingleplayerServerController_exportResponse;
          nles_SingleplayerServerController_exportResponse = null;
          complete(archive && archive.data ? new Uint8Array(archive.data).buffer : null);
          return false;
      }
      return false;
    }
    var launchHook = C.wrap('nmc_Minecraft_launchIntegratedServer', function (original) {
      return function () {
        if (!$rt_resuming() && (!task || task.phase !== 'launch')) local = null;
        return original.apply(this, arguments);
      };
    }) === 'wrapped';
    var tickHook = C.wrap('nmc_Minecraft_runTick', function (original) {
      return function (game) {
        var t = task, thread = $rt_nativeThread();
        if (!t || game !== t.game || !thread || ($rt_resuming() && t.thread !== thread)) return original.apply(this, arguments);
        if (!t.invoking && (Date.now() > t.deadline || (t.phase === 'worker' && !isTitleScreen(game.$currentScreen)))) {
          complete(null); return original.apply(this, arguments);
        }
        try {
          if (perform(t, game)) {
            t.invoking = $rt_suspending();
            t.thread = t.invoking ? thread : null;
            return;
          }
        } catch (e) { complete(null); fail('Crisp world operation', e); return; }
        return original.apply(this, arguments);
      };
    }) === 'wrapped';
    function schedule(t) {
      return new Promise(function (resolve) {
        t.resolve = resolve; t.deadline = Date.now() + 120000; task = t;
        // If rendering is suspended and no tick ever starts, fail visibly.
        t.timer = setTimeout(function () { if (task === t && !t.invoking) complete(null); }, 125000);
      });
    }
    function crispSharing(game) {
      return !!(local && local.game === game && game.$world && nlesl_LANServerController_lanRelaySocket);
    }
    C.wrapMethod('nmcg_GuiIngameMenu', '$initGui', function (original) {
      return function () {
        var out = original.apply(this, arguments);
        var button = this.$lanButton;
        if (!$rt_suspending() && button && button.$id1 === 7 && crispSharing(this.$mc1)) button.$enabled1 = 0;
        return out;
      };
    });
    C.wrapMethod('nmcg_GuiIngameMenu', '$actionPerformed', function (original) {
      return function (button) {
        var ui = window.forgejsUI;
        if (!$rt_resuming() && button && button.$id1 === 7 && crispSharing(this.$mc1)) return;
        if (!$rt_resuming() && button && button.$id1 === 1 && ui && ui.leaveCrisp && ui.leaveCrisp()) return;
        return original.apply(this, arguments);
      };
    });
    C.crispGuest = function () {
      var game = mc(), player = game && game.$world && game.$player;
      var connection = player && player.$connection;
      var network = connection && connection.$netManager0;
      if (network instanceof nlesl_LANClientNetworkManager && connection.$doneLoadingTerrain && network.$displayCode) return $rt_ustr(network.$displayCode);
      if (game && !game.$world && game.$currentScreen instanceof nmcg_GuiDisconnected) return 'disconnected';
      return null;
    };
    C.crispReturnTitle = function () {
      var game = mc();
      if (!tickHook || task || !game || game.$world || !(game.$currentScreen instanceof nmcg_GuiDisconnected)) return Promise.resolve(false);
      return schedule({ game: game, phase: 'returnTitle', title: new nmcg_GuiMainMenu });
    };
    C.crispLocalWorld = function (id) { return !!(local && local.id === id && local.game === mc()); };
    C.crispLaunchWorld = function (id, label, archive) {
      var game = mc();
      if (!launchHook || !tickHook || task || !game || game.$world || !C.canJoinFriend() ||
          (archive && (!(archive instanceof ArrayBuffer) || archive.byteLength > 20971520))) return Promise.resolve(null);
      // The importer uses the supplied name as its folder. Never reuse an old
      // local folder: if an import fails, it cannot replace a prior save.
      var salt = new Uint32Array(3); window.crypto.getRandomValues(salt);
      return schedule({ id: id, game: game, phase: 'worker', folder: $rt_str('crisp_' + Array.from(salt, function (n) { return n.toString(16).padStart(8, '0'); }).join('')),
        label: $rt_str(String(label).slice(0, 40)), bytes: archive ? new Uint8Array(archive) : null,
        seed: Long_fromInt(salt[0] | 0), settings: null, start: { $id1: 101 } });
    };
    C.crispSaveWorld = function (id) {
      var game = mc();
      if (task || !game || !C.crispLocalWorld(id) || (game.$world && (!game.$player || !game.$player.$connection ||
          !game.$player.$connection.$isIntegratedServer || (game.$currentScreen && !isPauseMenu(game.$currentScreen)))) ||
          (!game.$world && !isTitleScreen(game.$currentScreen))) return Promise.resolve(null);
      return schedule({ id: id, game: game, folder: local.folder, phase: game.$world ? 'quit' : 'saved', quit: { $id1: 1 } });
    };
  }

  function installScreenHooks() {
    var screens = ['nmcg_GuiMainMenu', 'nmcg_GuiIngameMenu'];
    var installed = 0;
    var i;
    for (i = 0; i < screens.length; i++) {
      var verdict = C.wrapMethod(screens[i], '$initGui', function (original) {
        return function () {
          var out = original.apply(this, arguments);
          try {
            var result = addButton(this);
            if (result === 'added') B.state.when = 'initGui';
            if (!$rt_suspending()) { installFriendsButton(this); installInviteButton(this); }
          } catch (e) {
            fail('initGui hook', e);
          }
          return out;
        };
      });
      if (verdict === 'wrapped') installed++;
      else if (window.console) window.console.warn('[forgejs] initGui hook ' + screens[i] + ': ' + verdict);
    }
    B.state.hooks = installed;
    return installed;
  }

  B.install = function () {
    var m = mc();
    if (!m) return 'no Minecraft instance';
    var screen = m.$currentScreen;
    if (!screen || !(isPauseMenu(screen) || isTitleScreen(screen))) {
      return 'not in the pause menu or title screen: ' + tn(screen);
    }
    return addButton(screen);
  };

  /* ---------- the symbol table, from the client's own scope ----------
   *
   * A mod names a client *static* by its java class and method, and this build
   * spells that jsClass_method — a plain function declaration inside the
   * client's function body. There is no global object holding them, so a page
   * outside that body cannot reach one by name. The epilogue is *inside* it,
   * which is the whole reason it exists, and a direct eval of a name here
   * resolves against that same scope (strict mode still reads outer bindings;
   * it only refuses to create new ones).
   *
   * So the page asks this for a function by name, and gets the client's own.
   * Nothing is generated, nothing is guessed: a name that does not resolve is
   * reported as missing, which is the difference between "the port is wrong"
   * and "this client is not that".
   *
   * And the class table: the client ships its own obfuscation map
   * (nleit_TeaVMRuntimeDeobfuscator_getAllClasses), so the java -> js class
   * direction comes from the client too. Both are lazy: nothing is scanned or
   * copied unless a mod actually asks for a symbol. */
  /* ---------- the canvas context the client asks for ----------
   *
   * The client creates its WebGL context with this attribute set:
   *
   *   { antialias: false, depth: false, powerPreference: "high-performance",
   *     desynchronized: true, preserveDrawingBuffer: false,
   *     premultipliedAlpha: false, alpha: false }
   *
   * desynchronized is a low-latency hint: it takes the canvas out of the normal
   * compositing queue, and how well that works is entirely up to the platform and
   * the driver. Where it works badly the page still runs, still renders, and
   * presents at a fraction of the rate the animation clock is ticking at — frames
   * are drawn and then not shown, so every measurement taken inside the page shows
   * work that finished, and the picture still stutters.
   *
   * This runs before any client code (the epilogue is spliced into the client's own
   * body, ahead of its main), so it is installed before the context exists. Turning
   * the hint off costs nothing when the platform handled it well, and window.__forgejsDesync
   * = true (and window.__forgejsHighPerformance = true) puts them back.
   */
  try {
    var proto = window.HTMLCanvasElement && window.HTMLCanvasElement.prototype;
    if (proto && typeof proto.getContext === 'function' && !proto.__forgejsGetContext) {
      var realGetContext = proto.getContext;
      proto.getContext = function (type, attrs) {
        try {
          if (attrs && attrs.desynchronized === true && window.__forgejsDesync !== true) {
            var copy = {};
            for (var key in attrs) {
              if (Object.prototype.hasOwnProperty.call(attrs, key)) copy[key] = attrs[key];
            }
            copy.desynchronized = false;
            /* and the GPU it is drawn on: high-performance asks for the discrete card,
             * and on a machine where that card is asleep, blocklisted or driving the
             * screen through a copy, the request can land the page on a slower path than
             * the default would have. default lets the browser keep WebGL on whichever
             * GPU is compositing. */
            if (window.__forgejsHighPerformance !== true) copy.powerPreference = 'default';
            return realGetContext.call(this, type, copy);
          }
        } catch (e) { /* an attribute is not worth a failed context */ }
        return realGetContext.apply(this, arguments);
      };
      proto.__forgejsGetContext = true;
    }
  } catch (e) { /* no canvas prototype here: nothing to adjust */ }

  var C = window.forgejsClient = window.forgejsClient || {};
  if (typeof nlesi_ClientPlatformSingleplayer_startIntegratedServer === 'function') singleplayer(window, C, false);

  /* ---------- the bisect ----------
   *
   * A launch that stops on the splash screen cannot be asked anything: no menu, no
   * panel, and no way to turn a part of this off and try again from inside it. So the
   * page can bisect itself, one launch per bundle.
   *
   * potato.forgejs.bisect = "0" starts it. Each launch installs exactly one bundle,
   * prints which, and moves the number on before the client starts: relaunch and the
   * next bundle is tried. The launch that hangs is the bundle that printed in the
   * console just before it — which is the answer, without needing to type anything
   * between attempts or to reach a screen that never appears.
   */
  var GROUPS = ['none', 'page', 'menu', 'screen', 'ctm', 'all'];
  var groupAt = GROUPS.length - 1;
  var bisectOn = false;
  try {
    var bisectRaw = window.localStorage && window.localStorage.getItem('potato.forgejs.bisect');
    if (bisectRaw !== null && bisectRaw !== undefined && bisectRaw !== '') {
      bisectOn = true;
      var wanted = parseInt(bisectRaw, 10);
      if (!isNaN(wanted) && wanted >= 0 && wanted < GROUPS.length) groupAt = wanted;
      var following = groupAt + 1;
      if (following < GROUPS.length) window.localStorage.setItem('potato.forgejs.bisect', String(following));
      else window.localStorage.removeItem('potato.forgejs.bisect');
    }
  } catch (e3) { /* no storage: everything, as usual */ }
  var group = GROUPS[groupAt];
  C.only = function (name) { return group === 'all' || group === name; };
  C.group = group;
  window.__forgejsGroup = group;
  if (bisectOn && window.console) {
    window.console.log('[forgejs] bisect ' + (groupAt + 1) + '/' + GROUPS.length
      + ': this launch installs only "' + group + '"'
      + (groupAt + 1 < GROUPS.length ? ' — the next relaunch tries "' + GROUPS[groupAt + 1] + '"'
        : ' — that was the last bundle'));
  }
  /**
   * Is a key held, from the client's own input state.
   *
   * A 1.12.2 mod asks LWJGL: org.lwjgl.input.Keyboard.isKeyDown(42). No JS build
   * ships LWJGL's input class, and the client keeps the same answer in its platform
   * input layer (nlei_PlatformInput_keyboardIsKeyDown, which is what its own
   * Keyboard.isKeyDown is). null means this build has no such function: the
   * caller reports that instead of answering "not held", because "not held" would
   * look exactly like a working gate.
   */
  C.keyDown = function (key) {
    /* resolved through the same lookup every other client symbol goes through: this
     * build keeps the platform functions in a scope a plain reference here does not
     * reach, while the direct eval in lookup does */
    var press = C.lookup('nlei_PlatformInput_keyboardIsKeyDown');
    if (typeof press !== 'function') return null;
    try {
      return !!press(key | 0);
    } catch (e) {
      /* the browser has no keyboard state until the page has focus: that is a
       * miss to report, not a "no key is held" */
      return null;
    }
  };

  C.lookup = function (name) {
    if (typeof name !== 'string' || !name) return null;
    try {
      var value = eval(name);
      return value === undefined ? null : value;
    } catch (e) {
      return null;
    }
  };
  /**
   * Run fn with the client's "resuming" state out of the way.
   *
   * TeaVM's resumable functions check $rt_resuming() on entry and, when it answers
   * true, pop the arguments back off the current native thread's stack instead of
   * reading the ones they were called with. That is correct for the call the
   * scheduler resumed, and wrong for anything *else* that runs in the same tick: a
   * mixin handler runs inside one of those functions and calls client methods, and
   * each of those pops a slot belonging to the outer chain. TeaVM answers
   * Invalid recorded state, the frame is lost, and the client is left mid-state —
   * which is a freeze, not a log line.
   *
   * So the mark is cleared for the duration (status is what isResuming reads) and
   * put back afterwards. A handler that suspended inside leaves the thread in its
   * suspended state, and that is not overwritten: the suspension owns the thread.
   */
  C.withoutFrameBudget = function (fn) {
    if (typeof fn !== 'function') return undefined;
    var thread = null;
    try { thread = eval('$rt_currentNativeThread'); } catch (e) { thread = null; }
    if (!thread || typeof thread.isResuming !== 'function' || !thread.isResuming()) return fn();
    var status = thread.status;
    thread.status = 0;
    try {
      return fn();
    } finally {
      if (thread.status === 0) thread.status = status;
    }
  };
  C.deobf = function () {
    if (C.raw !== undefined) return C.raw;
    try {
      C.raw = nleit_TeaVMRuntimeDeobfuscator_getAllClasses();
    } catch (e) {
      C.raw = null;
    }
    return C.raw;
  };
  /**
   * Replace a client function with a wrapper around it.
   *
   * A TeaVM method in this build is a plain function declaration inside the
   * client's body, and its callers name it directly (nmcg_GuiIngame_render-
   * GameOverlay($this, pt)), so the only way to run something on every frame is
   * to replace that binding. Strict mode forbids eval from *creating* bindings in
   * this scope, but assignment resolves up the scope chain and lands on the
   * existing declaration, which is exactly what is wanted here.
   *
   * Everything is guarded and the result is a string, never a throw: a wrapper
   * that cannot be installed has to cost the overlay, not the launch.
   */
  C.wrap = function (name, factory) {
    if (typeof name !== 'string' || !name || typeof factory !== 'function') return 'wrap: bad arguments';
    var original = C.lookup(name);
    if (typeof original !== 'function') return 'wrap: no function named ' + name;
    var replacement;
    try {
      replacement = factory(original);
    } catch (e) {
      return 'wrap: factory failed: ' + (e && e.message ? e.message : String(e));
    }
    if (typeof replacement !== 'function') return 'wrap: the factory did not answer a function';
    try {
      eval(name + ' = replacement');
    } catch (e) {
      return 'wrap: assignment failed: ' + (e && e.message ? e.message : String(e));
    }
    C.wrapped = C.wrapped || {};
    C.wrapped[name] = true;
    return 'wrapped';
  };

  var commandRuntime = null;
  C.installClientCommands = function (runtime) {
    commandRuntime = runtime;
    if (C.clientCommandHook) return C.clientCommandHook;
    C.clientCommandHook = C.wrap('nmce_EntityPlayerSP_sendChatMessage', function (original) {
      return function (player, text) {
        // A resumed send owns the stack; only intercept a fresh chat send.
        if (commandRuntime && !$rt_resuming() && text != null) {
          var handled = commandRuntime.runClientCommand(player, $rt_ustr(text), function (message) {
            commandRuntime.showClientCommandError(player, message);
          });
          if (handled !== 0) return;
        }
        return original.apply(this, arguments);
      };
    });
    C.clientCommandLocalCompletionHook = C.wrap('nmu_TabCompleter_complete', function (original) {
      var localThreads = new WeakMap();
      return function (completer) {
        var thread = $rt_nativeThread(), resuming = $rt_resuming();
        var local = resuming ? localThreads.get(thread) : null;
        if (!resuming && commandRuntime && !completer.$didComplete) {
          var game = mc(), screen = game && game.$currentScreen, field = completer.$textField;
          if (screen && screen.$tabCompleter === completer && field && field.$text1) {
            try {
              var left = $rt_ustr(field.$text1).slice(0, field.$cursorPosition);
              var matches = commandRuntime.completeClientCommand(game.$player, left, true);
              if (matches.length) {
                local = $rt_createArrayFromData(jl_String, matches.map(function (name) { return $rt_str(name); }));
                completer.$requestedCompletions = 1;
              }
            } catch (error) { globalThis.console?.warn('[forgejs] local command completion failed', error); }
          }
        }
        if (!local) return original.apply(this, arguments);
        nmu_TabCompleter_setCompletions(completer, local);
        if ($rt_suspending()) localThreads.set(thread, local);
        else { localThreads.delete(thread); completer.$requestedCompletions = 0; }
      };
    });
    C.clientCommandCompletionHook = C.wrap('nmcg_GuiChat_setCompletions', function (original) {
      return function (screen, answers) {
        // The vanilla response handler owns cycling, cursor replacement and its
        // resumable stack. Only augment the response on the initial call.
        if (!$rt_resuming() && commandRuntime && answers && answers.data) {
          var game = mc(), completer = screen && screen.$tabCompleter;
          var field = completer && completer.$textField;
          if (game && game.$currentScreen === screen && completer && completer.$requestedCompletions && field && field.$text1) {
            try {
              var left = $rt_ustr(field.$text1).slice(0, field.$cursorPosition);
              var additions = commandRuntime.completeClientCommand(game.$player, left, true);
              if (additions.length) {
                var merged = new Map();
                for (var i = 0; i < answers.data.length; i++) {
                  var answer = answers.data[i];
                  if (answer != null) merged.set($rt_ustr(answer), answer);
                }
                additions.forEach(function (answer) { if (!merged.has(answer)) merged.set(answer, $rt_str(answer)); });
                answers = $rt_createArrayFromData(jl_String, Array.from(merged.values()));
              }
            } catch (error) { globalThis.console?.warn('[forgejs] client command completion failed', error); }
          }
        }
        return original.call(this, screen, answers);
      };
    });
    return C.clientCommandHook;
  };

  // Replace lightmaps and smooth AO multipliers; vanilla still owns geometry and tint.
  var forgeLightPipelineEnabled = function () { return true; };
  C.installForgeFlatLighting = function (enabled) {
    if (typeof enabled === 'function') forgeLightPipelineEnabled = enabled;
    if (C.forgeFlatLighting) return C.forgeFlatLighting;
    var lighting = window.ForgeJS.require('tools/forgejs/forge/block-lighting.js');
    var active = new WeakMap(), pending = new WeakMap();
    // A RegionRenderCache is created per rebuild. Keep only its last block's
    // lightmap, so face batches reuse samples without retaining a chunk grid.
    var flatSamples = new WeakMap(), smoothSamples = new WeakMap();
    function meshSample(cache, args) {
      var access = args[1], pos = args[3];
      if (typeof nmcr_RegionRenderCache !== 'function' || !(access instanceof nmcr_RegionRenderCache)) return null;
      var hit = cache.get(access);
      if (hit && hit.block === args[2] && hit.x === pos.$x0 && hit.y === pos.$y0 && hit.z === pos.$z0) return hit;
      var entry = { block: args[2], x: pos.$x0, y: pos.$y0, z: pos.$z0 };
      cache.set(access, entry);
      return entry;
    }
    var sides = [[null,0,0,0], ['DOWN',0,-1,0], ['UP',0,1,0], ['NORTH',0,0,-1],
      ['SOUTH',0,0,1], ['WEST',-1,0,0], ['EAST',1,0,0]];
    if (typeof nleo_WorldRenderer_addVertexData !== 'function' || typeof nleo_WorldRenderer_putBrightness4 !== 'function' ||
        typeof nmbs_BlockStateContainer$StateImplementation_getPackedLightmapCoords !== 'function' ||
        typeof nmbs_BlockStateContainer$StateImplementation_isFullCube !== 'function' ||
        typeof nmum_BlockPos__init_0 !== 'function' || typeof nmcr_BlockModelRenderer_renderQuadsFlat !== 'function') return 'native flat lighting unavailable';
    var stats = C.forgeFlatLightingStats = { calls: 0, batches: 0, vertexWrites: 0, lightWrites: 0, quads: 0, smoothQuads: 0, changedFlat: 0, changedSmooth: 0, smoothShadedQuads: 0 };
    C.wrap('nleo_WorldRenderer_addVertexData', function (original) {
      return function (buffer, data) {
        var state = active.get($rt_nativeThread());
        if (state && state.buffer === buffer && data && data.data && data.data.length === 28) { state.vertices = data.data; stats.vertexWrites++; }
        return original.apply(this, arguments);
      };
    });
    C.wrap('nleo_WorldRenderer_putBrightness4', function (original) {
      return function (buffer) {
        var state = active.get($rt_nativeThread());
        if (!$rt_resuming() && state && state.buffer === buffer && state.vertices) {
          stats.lightWrites++;
          var computed = state.lightmap(state.vertices);
          var light = state.smooth ? computed?.light : computed;
          state.vertices = null;
          if (light && light.every(Number.isInteger)) {
            var changed = light[0] !== arguments[1] || light[1] !== arguments[2] ||
              light[2] !== arguments[3] || light[3] !== arguments[4];
            if (state.smooth) {
              stats.smoothQuads++;
              if (changed) stats.changedSmooth++;
              // The renderer has just computed vanilla AO. Replace its four
              // multipliers before it reads them to apply tinted/untinted color.
              var colors = state.args[8]?.$vertexColorMultiplier?.data;
              if (colors?.length === 4 && computed.shade?.every(Number.isFinite)) {
                for (var i = 0; i < 4; i++) colors[i] = computed.shade[i];
                stats.smoothShadedQuads++;
              }
            }
            else { stats.quads++; if (changed) stats.changedFlat++; }
            return original.call(this, buffer, light[0], light[1], light[2], light[3]);
          }
        }
        return original.apply(this, arguments);
      };
    });
    C.forgeFlatLighting = C.wrap('nmcr_BlockModelRenderer_renderQuadsFlat', function (original) {
      return function (renderer, access, block, pos) {
        stats.calls++;
        var thread = $rt_nativeThread(), resuming = $rt_resuming(), state = resuming ? pending.get(thread) : null;
        if (!state) {
          if (resuming || !forgeLightPipelineEnabled() || !thread || !block || !block.$block || !pos || !access ||
              typeof block.$block.$isFullCube0 !== 'function' || typeof block.$block.$getPackedLightmapCoords0 !== 'function') {
            return original.apply(this, arguments);
          }
          stats.batches++;
          var args = Array.prototype.slice.call(arguments), sample = meshSample(flatSamples, args);
          state = { args: args, entry: sample, packed: new Map(), buffer: arguments[6], index: 0, stage: 0 };
          if (sample?.lightmap) {
            state.lightmap = sample.lightmap;
            state.index = sides.length;
            state.stage = 1;
          }
        }
        function pause() { pending.set(thread, state); }
        var args = state.args;
        if (!state.stage) {
          state.full = !!nmbs_BlockStateContainer$StateImplementation_isFullCube(args[2]);
          if ($rt_suspending()) { pause(); return; }
          state.stage = 1;
        }
        while (state.index < sides.length) {
          var side = sides[state.index], base = args[3];
          state.sample ||= nmum_BlockPos__init_0(base.$x0 + side[1], base.$y0 + side[2], base.$z0 + side[3]);
          var value = nmbs_BlockStateContainer$StateImplementation_getPackedLightmapCoords(args[2], args[1], state.sample);
          if ($rt_suspending()) { pause(); return; }
          state.packed.set(side[0], value);
          state.index++;
          state.sample = null;
        }
        if (!state.lightmap) {
          var full = state.full, samples = state.packed;
          state.lightmap = words => lighting.flatQuadBrightness(words, full, samples);
          if (state.entry) state.entry.lightmap = state.lightmap;
        }
        active.set(thread, state);
        try { return original.apply(this, args); }
        finally {
          active.delete(thread);
          if ($rt_suspending()) pause(); else pending.delete(thread);
        }
      };
    });
    C.installForgeSmoothLightmap = function () {
      if (C.forgeSmoothLightmap) return C.forgeSmoothLightmap;
      if (typeof nmcr_RegionRenderCache_getBlockState !== 'function') return 'native region cache unavailable';
      var smoothPending = new WeakMap();
      C.forgeSmoothLightmap = C.wrap('nmcr_BlockModelRenderer_renderQuadsSmooth', function (original) {
        return function (renderer, access, block, pos, buffer) {
          var thread = $rt_nativeThread(), resume = $rt_resuming(), state = resume && smoothPending.get(thread);
          if (!state) {
            if (resume || !forgeLightPipelineEnabled() || !thread || !block?.$block || !pos || typeof nmcr_RegionRenderCache !== 'function' ||
                !(access instanceof nmcr_RegionRenderCache)) return original.apply(this, arguments);
            var args = Array.prototype.slice.call(arguments), sample = meshSample(smoothSamples, args);
            state = { args: args, entry: sample, lightmap: sample?.lightmap, smooth: true, buffer: buffer, samples: [] };
          }
          var args = state.args;
          try {
            if (state.fallback) return original.apply(this, args);
            while (!state.lightmap && state.samples.length < 27) {
              var i = state.samples.length, base = args[3];
              state.sample ||= nmum_BlockPos__init_0(base.$x0 + (i / 9 | 0) - 1,
                base.$y0 + ((i % 9) / 3 | 0) - 1, base.$z0 + i % 3 - 1);
              if (!state.neighbor) {
                state.neighbor = nmcr_RegionRenderCache_getBlockState(args[1], state.sample);
                if ($rt_suspending()) return;
                if (!state.neighbor?.$block || typeof state.neighbor.$block.$getPackedLightmapCoords0 !== 'function') {
                  state.fallback = true;
                  return original.apply(this, args);
                }
              }
              if (state.packed === undefined) {
                var packed = nmbs_BlockStateContainer$StateImplementation_getPackedLightmapCoords(state.neighbor, args[1], state.sample);
                if ($rt_suspending()) return;
                state.packed = packed;
              }
              var shade;
              if (typeof nmbs_BlockStateContainer$StateImplementation_getAmbientOcclusionLightValue === 'function' &&
                  typeof state.neighbor.$block.$getAmbientOcclusionLightValue === 'function') {
                shade = nmbs_BlockStateContainer$StateImplementation_getAmbientOcclusionLightValue(state.neighbor);
                if ($rt_suspending()) return;
              }
              state.samples.push({ packed: state.packed, opacity: state.neighbor.$block.$lightOpacity, ao: shade });
              state.neighbor = state.sample = null;
              state.packed = undefined;
            }
            state.lightmap ||= lighting.nativeSmoothLighting(state.samples, args[2].$block.$lightOpacity >= 15);
            if (state.lightmap) {
              if (state.entry) state.entry.lightmap = state.lightmap;
              active.set(thread, state);
            }
            return original.apply(this, args);
          } finally {
            active.delete(thread);
            if ($rt_suspending()) smoothPending.set(thread, state); else smoothPending.delete(thread);
          }
        };
      });
      return C.forgeSmoothLightmap;
    };
    return C.forgeFlatLighting;
  };

  C.installForgeRenderContext = function (runtime) {
    if (C.forgeRenderContext) return C.forgeRenderContext;
    function scoped(symbol, property) {
      var resumed = new WeakMap();
      return C.wrap(symbol, function (original) {
        return function (receiver, value) {
          var thread = $rt_nativeThread(), previous = runtime.forgeClient[property];
          if (thread && $rt_resuming() && resumed.has(thread)) value = resumed.get(thread);
          if (value !== undefined) runtime.forgeClient[property] = value;
          try { return original.apply(this, arguments); }
          finally {
            if (thread && $rt_suspending()) resumed.set(thread, value);
            else if (thread) resumed.delete(thread);
            runtime.forgeClient[property] = previous;
          }
        };
      });
    }
    function dimensionOverride(symbol, kind) {
      return C.wrap(symbol, function (original) {
        return function (renderer, partialTicks) {
          if (!$rt_resuming()) {
            var game = mc(), world = game && game.$world;
            if (world && runtime.renderDimensionOverride(kind, partialTicks, world, game)) return;
          }
          return original.apply(this, arguments);
        };
      });
    }
    var fovPlayers = new WeakMap();
    C.forgeRenderContext = {
      pass: scoped('nmcr_EntityRenderer_renderWorldPass', 'pass'),
      layer: scoped('nmcr_RenderGlobal_renderBlockLayer', 'layer'),
      sky: dimensionOverride('nmcr_RenderGlobal_renderSky0', 'Sky'),
      cloud: dimensionOverride('nlem_EaglerCloudRenderer_renderClouds', 'Cloud'),
      weather: dimensionOverride('nmcr_EntityRenderer_renderRainSnow', 'Weather'),
      fov: C.wrap('nmce_AbstractClientPlayer_getFovModifier', function (original) {
        return function (player) {
          var thread = $rt_nativeThread();
          if (thread && $rt_resuming() && fovPlayers.has(thread)) player = fovPlayers.get(thread);
          var value = original.apply(this, arguments);
          if ($rt_suspending()) {
            if (thread) fovPlayers.set(thread, player);
            return value;
          }
          if (thread) fovPlayers.delete(thread);
          if (!player || !Number.isFinite(value)) return value;
          var adjusted = runtime.clientHooks.getOffsetFOV(player, value);
          return Number.isFinite(adjusted) ? adjusted : value;
        };
      })
    };
    return C.forgeRenderContext;
  };

  // getTexture can cache a miss. A later bind must load the texture instead
  // of dereferencing the cached null (notably when entering the world's HUD).
  if (typeof nmcrt_TextureManager_bindTexture === 'function') {
    nmcrt_TextureManager_bindTexture = lifecycle(nmcrt_TextureManager_bindTexture,
      function (_, location) {
        if (location && location.$cachedPointerType === 1 && location.$cachedPointer === null) {
          location.$cachedPointerType = 0;
        }
      });
  }

  /* World-side events, spec'd from Forge's own World.java.patch and
   * ForgeEventFactory: each bridge below is the call-site shape the patch
   * writes, the event is built from the contract's fields, and only the patch's
   * own decision (cancel, a replacement value, a boolean) comes back. There is
   * no mod, no class name and no asset path anywhere in these hooks — a mod
   * listener registers against the contract and the post does the rest. A
   * listener that throws is recorded on the run report instead of thrown, so
   * one bad handler cannot stop the tick that posted the event. */
  C.installForgeWorldEvents = function (runtime) {
    C.__forgejsWorldEvents = 1;
    function failure(type, error) {
      var report = window.__forgejsRun;
      if (report) {
        report.worldEventErrors = report.worldEventErrors || {};
        report.worldEventErrors[type] = String((error && error.message) || error);
      }
    }
    function post(type, fields) {
      try {
        return runtime.bus.postFromClient(runtime.makeEvent(type, fields));
      } catch (error) {
        failure(type, error);
        return false;
      }
    }
    C.beforeEntityJoin = function (entity, world) {
      return post('net.minecraftforge.event.entity.EntityJoinWorldEvent', { entity: entity, world: world });
    };
    C.beforePlaySound = function (player, sound, category, volume, pitch) {
      try {
        var event = runtime.makeEvent('net.minecraftforge.event.entity.PlaySoundAtEntityEvent', {
          entity: player, sound: sound, category: category, volume: volume, pitch: pitch
        });
        if (runtime.bus.postFromClient(event)) return null;
        if (event.getSound() == null) return null;
        if (event.getSound() !== sound || event.getCategory() !== category ||
            event.getVolume() !== volume || event.getPitch() !== pitch) {
          return { sound: event.getSound(), category: event.getCategory(), volume: event.getVolume(), pitch: event.getPitch() };
        }
        return undefined;
      } catch (error) {
        failure('PlaySoundAtEntityEvent', error);
        return undefined;
      }
    };
    /* The contract wants a real Java EnumSet, so it is built the way the
     * decoded client builds one: ju_EnumSet.noneOf(EnumFacing.class) plus
     * EnumSet.add for every side except the skipped face. If that materialises
     * asynchronously the call site retries the case instead of posting a
     * half-built set. */
    function neighborSides(skipSide) {
      var set = ju_EnumSet_noneOf($rt_cls(nmu_EnumFacing));
      if ($rt_suspending()) return null;
      var all = [nmu_EnumFacing_UP, nmu_EnumFacing_DOWN, nmu_EnumFacing_NORTH,
                 nmu_EnumFacing_SOUTH, nmu_EnumFacing_EAST, nmu_EnumFacing_WEST];
      for (var i = 0; i < all.length; i++) {
        if (all[i] !== skipSide) set.$add(all[i]);
      }
      return set;
    }
    C.cancelNeighborNotify = function (world, pos, state, force, skipSide) {
      try {
        var sides = neighborSides(skipSide || null);
        if (sides === null) return false;
        return post('net.minecraftforge.event.world.BlockEvent$NeighborNotifyEvent', {
          world: world, pos: pos, state: state, sides: sides, force: force
        });
      } catch (error) {
        failure('NeighborNotifyEvent', error);
        return false;
      }
    };
    /* The single-side form BlockRedstoneDiode.notifyNeighbors posts: only the
     * diode's own facing is in the set, the way ForgeEventFactory.
     * onNeighborNotify is called with EnumSet.of(opposite) there. Returns true
     * when a listener canceled. */
    C.cancelNeighborNotifySide = function (world, pos, state, side) {
      try {
        var sides = ju_EnumSet_noneOf($rt_cls(nmu_EnumFacing));
        if ($rt_suspending()) return false;
        sides.$add(side);
        return post('net.minecraftforge.event.world.BlockEvent$NeighborNotifyEvent', {
          world: world, pos: pos, state: state, sides: sides, force: false
        });
      } catch (error) {
        failure('NeighborNotifyEvent', error);
        return false;
      }
    };
    C.onExplosionStart = function (world, explosion) {
      return post('net.minecraftforge.event.world.ExplosionEvent$Start', { world: world, explosion: explosion });
    };
    C.onExplosionDetonate = function (world, explosion, entities) {
      return post('net.minecraftforge.event.world.ExplosionEvent$Detonate', {
        world: world, explosion: explosion, entities: entities
      });
    };
    C.canEntityUpdate = function (entity) {
      try {
        var event = runtime.makeEvent('net.minecraftforge.event.entity.EntityEvent$CanUpdate', { entity: entity });
        runtime.bus.postFromClient(event);
        return !!event.getCanUpdate();
      } catch (error) {
        failure('EntityEvent$CanUpdate', error);
        return false;
      }
    };
    /* ChunkGeneratorEvent family fires from the generators' biome-surface and
     * noise-field seams. ReplaceBiomeBlocks carries a Result verdict — only
     * DENY skips vanilla's replacement pass (a handler error proceeds, so a
     * broken mod cannot blank the world); InitNoiseField is Result-shaped too,
     * DENY hands the event's noise array back to the caller as the result. */
    C.replaceBiomeBlocks = function (generator, x, z, primer, world) {
      try {
        var event = runtime.makeEvent('net.minecraftforge.event.terraingen.ChunkGeneratorEvent$ReplaceBiomeBlocks', {
          gen: generator, x: x, z: z, primer: primer, world: world
        });
        runtime.bus.postFromClient(event);
        var result = event.getResult ? event.getResult() : null;
        var name = result && (result.$enumName || result);
        return name !== 'DENY';
      } catch (error) {
        failure('ChunkGeneratorEvent$ReplaceBiomeBlocks', error);
        return true;
      }
    };
    C.initNoiseField = function (generator, noise, x, y, z, sizeX, sizeY, sizeZ) {
      try {
        var event = runtime.makeEvent('net.minecraftforge.event.terraingen.ChunkGeneratorEvent$InitNoiseField', {
          gen: generator, noise: noise, x: x, y: y, z: z, sizeX: sizeX, sizeY: sizeY, sizeZ: sizeZ
        });
        runtime.bus.postFromClient(event);
        var result = event.getResult ? event.getResult() : null;
        var name = result && (result.$enumName || result);
        if (name === 'DENY') return event.getNoisefield();
        return null;
      } catch (error) {
        failure('ChunkGeneratorEvent$InitNoiseField', error);
        return null;
      }
    };
    /* Forge's Block.onPlantGrow: the soil hook trees fire after a successful
     * plant. BlockGrass's override turns grass to dirt (what vanilla's tree
     * setDirtAt did inline — and farmland, which setDirtAt also converted,
     * deliberately keeps its farmland under Forge); mod blocks may attach
     * $onPlantGrow. The state is fetched here so call sites stay on pooled
     * vars; true means handled, undefined means the call site runs its vanilla
     * setDirtAt fallback. */
    C.onPlantGrow = function (world, pos, source) {
      try {
        var state = nmw_World_getBlockState(world, pos);
        if ($rt_suspending()) return undefined;
        var block = state && state.$block;
        if (block && typeof block.$onPlantGrow === 'function') {
          block.$onPlantGrow(state, world, pos, source);
          return true;
        }
        if (block === nmi_Blocks_GRASS) {
          nmw_World_setBlockState(world, pos, nmi_Blocks_DIRT.$defaultBlockState, 3);
          if ($rt_suspending()) return undefined;
        }
        return true;
      } catch (error) {
        failure('onPlantGrow', error);
        return undefined;
      }
    };
    /* LivingSpawn hooks the spawner calls: CheckSpawn carries the Result
     * verdict, returned as 0/1/2 (DEFAULT/ALLOW/DENY) so the call site can
     * keep vanilla's two spawn checks on DEFAULT and short-circuit on the
     * others; SpecialSpawn is cancel-shaped — canceled means the special
     * spawn took the mob and onInitialSpawn must be skipped. */
    C.canEntitySpawn = function (entity, world, x, y, z) {
      try {
        var event = runtime.makeEvent('net.minecraftforge.event.entity.living.LivingSpawnEvent$CheckSpawn', {
          entity: entity, world: world, x: x, y: y, z: z, spawner: null
        });
        runtime.bus.postFromClient(event);
        var result = event.getResult ? event.getResult() : null;
        var name = result && (result.$enumName || result);
        if (name === 'DENY') return 2;
        if (name === 'ALLOW') return 1;
        return 0;
      } catch (error) {
        failure('LivingSpawnEvent$CheckSpawn', error);
        return 0;
      }
    };
    C.doSpecialSpawn = function (entity, world, x, y, z) {
      return post('net.minecraftforge.event.entity.living.LivingSpawnEvent$SpecialSpawn', {
        entity: entity, world: world, x: x, y: y, z: z
      });
    };
    C.getPotentialSpawns = function (world, type, pos, list) {
      try {
        var event = runtime.makeEvent('net.minecraftforge.event.world.WorldEvent$PotentialSpawns', {
          world: world, type: type, pos: pos, list: list
        });
        runtime.bus.postFromClient(event);
        return event.getList();
      } catch (error) {
        failure('WorldEvent$PotentialSpawns', error);
        return list;
      }
    };
    /* BiomeEvent.Get{Grass,Foliage,Water}Color — result events: a listener
     * may replace the color via setNewColor, otherwise the original passes
     * through, and a listener failure stays on the vanilla color. */
    C.biomeColor = function (biome, kind, original) {
      try {
        var event = runtime.makeEvent('net.minecraftforge.event.terraingen.BiomeEvent$Get' + kind + 'Color', { biome: biome, original: original });
        runtime.bus.postFromClient(event);
        return event.getNewColor();
      } catch (error) {
        failure('BiomeEvent$Get' + kind + 'Color', error);
        return original;
      }
    };
    /* ForgeEventFactory.getExperienceDrop — the death XP path posts the drop
     * event so a listener can rewrite the orb count; makeEvent never runs the
     * ctor, so dropped (the getter mods read) is seeded from the original. */
    C.getExperienceDrop = function (entity, player, amount) {
      try {
        var event = runtime.makeEvent('net.minecraftforge.event.entity.living.LivingExperienceDropEvent', {
          entity: entity, attacker: player, original: amount, dropped: amount
        });
        runtime.bus.postFromClient(event);
        return event.getDroppedExperience();
      } catch (error) {
        failure('LivingExperienceDropEvent', error);
        return amount;
      }
    };
    /* PlayerEvent$BreakSpeed — a canceled post maps to Forge's -1 sentinel,
     * which the call site clamps to zero; otherwise the listener's new speed
     * passes through. The client's dig-speed fn no longer threads the block
     * position, so the event carries a null pos. */
    C.getBreakSpeed = function (player, state, speed, pos) {
      try {
        var event = runtime.makeEvent('net.minecraftforge.event.entity.player.PlayerEvent$BreakSpeed', {
          entity: player, state: state, originalSpeed: speed, newSpeed: speed,
          pos: pos === undefined ? null : pos
        });
        if (runtime.bus.postFromClient(event)) return -1;
        return event.getNewSpeed();
      } catch (error) {
        failure('PlayerEvent$BreakSpeed', error);
        return speed;
      }
    };
    /* PlayerEvent$HarvestCheck — the listener may flip canHarvest after the
     * tool/stack check; returns 0/1, or undefined when nothing listened so
     * the call site keeps the vanilla answer. */
    C.doPlayerHarvestCheck = function (player, state, success) {
      try {
        var event = runtime.makeEvent('net.minecraftforge.event.entity.player.PlayerEvent$HarvestCheck', {
          entity: player, state: state, success: success ? true : false
        });
        runtime.bus.postFromClient(event);
        return event.canHarvest() ? 1 : 0;
      } catch (error) {
        failure('PlayerEvent$HarvestCheck', error);
        return undefined;
      }
    };
    /* LivingSpawnEvent$AllowDespawn — the periodic despawn roll consults the
     * listener: DENY pins the age, ALLOW kills now, DEFAULT falls through to
     * the vanilla distance logic. Returns the enum name or undefined. */
    C.canEntityDespawn = function (entity) {
      try {
        var event = runtime.makeEvent('net.minecraftforge.event.entity.living.LivingSpawnEvent$AllowDespawn', { entity: entity });
        runtime.bus.postFromClient(event);
        var result = event.getResult ? event.getResult() : null;
        var name = result && (result.$enumName || result);
        if (name === 'DENY') return 'DENY';
        if (name === 'ALLOW') return 'ALLOW';
        return undefined;
      } catch (error) {
        failure('LivingSpawnEvent$AllowDespawn', error);
        return undefined;
      }
    };
    /* LivingPackSizeEvent — result event: ALLOW hands back the listener's
     * pack cap (seeded to the ctor's 0), anything else keeps the vanilla
     * per-species cap via undefined at the call site. */
    C.getMaxSpawnPackSize = function (entity) {
      try {
        var event = runtime.makeEvent('net.minecraftforge.event.entity.living.LivingPackSizeEvent', {
          entity: entity, maxPackSize: 0
        });
        runtime.bus.postFromClient(event);
        var result = event.getResult ? event.getResult() : null;
        var name = result && (result.$enumName || result);
        if (name === 'ALLOW') return event.getMaxPackSize();
        return undefined;
      } catch (error) {
        failure('LivingPackSizeEvent', error);
        return undefined;
      }
    };
    /* AttackEntityEvent — a canceled post stops the attack before the
     * vanilla canBeAttackedWithItem/hitByEntity chain. The onLeftClickEntity
     * half of Forge's hook is a mod-Item override and stays vanilla here. */
    C.attackEntity = function (player, target) {
      return !canceled('net.minecraftforge.event.entity.player.AttackEntityEvent', { entity: player, target: target });
    };
    /* CriticalHitEvent — mirrors ForgeHooks.getCriticalHit: ALLOW always
     * crits, DEFAULT crits only when the vanilla conditions held, DENY never
     * does. Returns the damage modifier, null (no crit), or undefined when
     * the event class is missing so the call site keeps the vanilla roll. */
    C.getCriticalHit = function (player, target, vanillaCritical, damageModifier) {
      try {
        var event = runtime.makeEvent('net.minecraftforge.event.entity.player.CriticalHitEvent', {
          entity: player, target: target, damageModifier: damageModifier,
          vanillaCritical: vanillaCritical ? true : false
        });
        runtime.bus.postFromClient(event);
        var result = event.getResult ? event.getResult() : null;
        var name = result && (result.$enumName || result);
        if (name === 'DENY') return null;
        var mod = typeof event.getDamageModifier === 'function' ? event.getDamageModifier() : event.$damageModifier;
        if (name === 'ALLOW') return mod;
        return vanillaCritical ? mod : null;
      } catch (error) {
        failure('CriticalHitEvent', error);
        return undefined;
      }
    };
    /* LootingLevelEvent — the death-drop looting roll: listeners may raise or
     * lower the killer's enchantment level; undefined keeps the base value
     * the call site computed. */
    C.getLootingLevel = function (target, cause, level) {
      try {
        var event = runtime.makeEvent('net.minecraftforge.event.entity.living.LootingLevelEvent', {
          entity: target, damageSource: cause, lootingLevel: level
        });
        runtime.bus.postFromClient(event);
        return event.getLootingLevel();
      } catch (error) {
        failure('LootingLevelEvent', error);
        return undefined;
      }
    };
    /* EntityTravelToDimensionEvent — a canceled post returns null from
     * changeDimension before any repositioning. */
    C.travelToDimension = function (entity, dimension) {
      return !canceled('net.minecraftforge.event.entity.EntityTravelToDimensionEvent', { entity: entity, dimension: dimension });
    };
    /* batch24: ITeleporter.isVanilla for the changeDimension hardcode gates.
     * Probes both realms ($isVanilla on the payload Teleporter, isVanilla on
     * a jar ITeleporter); an unanswerable target reads as vanilla so the
     * default (bridge-less) flow matches Forge's own teleporter. */
    C.isVanillaTeleporter = function (teleporter) {
      try {
        if (!teleporter) return true;
        var fn = typeof teleporter.$isVanilla === 'function' ? teleporter.$isVanilla
          : (typeof teleporter.isVanilla === 'function' ? teleporter.isVanilla : null);
        return fn ? !!fn.call(teleporter) : true;
      } catch (error) { failure('isVanillaTeleporter', error); return true; }
    };
    /* batch24: origin/destination movement-factor ratio for changeDimension's
     * coordinate scaling (Forge's moveFactor line). Probes both provider
     * realms; a missing factor or a broken provider reads as 1.0, which is
     * Forge's overworld default. Non-suspending (pure double reads). */
    C.dimensionMoveFactor = function (from, to) {
      var factor = function (world) {
        var provider = world && (world.$provider || world.provider);
        if (!provider) return 1.0;
        var fn = typeof provider.$getMovementFactor === 'function' ? provider.$getMovementFactor
          : (typeof provider.getMovementFactor === 'function' ? provider.getMovementFactor : null);
        var value = fn ? fn.call(provider) : 1.0;
        return value > 0 ? value : 1.0;
      };
      try {
        return factor(from) / factor(to);
      } catch (error) { failure('dimensionMoveFactor', error); return 1.0; }
    };
    /* PlayerSleepInBedEvent — a listener may answer with a SleepResult that
     * replaces the sleep attempt; null/undefined keeps the vanilla flow. */
    C.onPlayerSleepInBed = function (player, pos) {
      try {
        var event = runtime.makeEvent('net.minecraftforge.event.entity.player.PlayerSleepInBedEvent', {
          entity: player, pos: pos
        });
        runtime.bus.postFromClient(event);
        return event.getResultStatus ? event.getResultStatus() : null;
      } catch (error) {
        failure('PlayerSleepInBedEvent', error);
        return undefined;
      }
    };
    /* SleepingTimeCheckEvent — ALLOW lets the sleeper stay past daytime,
     * DENY rejects with NOT_POSSIBLE_NOW, DEFAULT hands undefined back so
     * the call site runs the vanilla isDaytime check. */
    C.fireSleepingTimeCheck = function (player, pos) {
      try {
        var event = runtime.makeEvent('net.minecraftforge.event.entity.player.SleepingTimeCheckEvent', {
          entity: player, pos: pos
        });
        runtime.bus.postFromClient(event);
        var result = event.getResult ? event.getResult() : null;
        var name = result && (result.$enumName || result);
        if (name === 'ALLOW') return true;
        if (name === 'DENY') return false;
        return undefined;
      } catch (error) {
        failure('SleepingTimeCheckEvent', error);
        return undefined;
      }
    };
    /* PlayerWakeUpEvent — informational post at the top of wakeUpPlayer. */
    C.onPlayerWakeup = function (player, immediately, updateWorldFlag, setSpawn) {
      return canceled('net.minecraftforge.event.entity.player.PlayerWakeUpEvent', {
        entity: player, wakeImmediately: immediately ? true : false,
        updateWorldFlag: updateWorldFlag ? true : false, setSpawn: setSpawn ? true : false
      });
    };
    /* ItemExpireEvent — the vanilla age>=lifespan roll consults the
     * listener: a canceled post keeps the item alive for getExtraLife() more
     * ticks, an uncanceled post maps to -1 (setDead), like
     * ForgeEventFactory.onItemExpire. */
    C.onItemExpire = function (entity) {
      try {
        var event = runtime.makeEvent('net.minecraftforge.event.entity.item.ItemExpireEvent', {
          entity: entity, extraLife: 0
        });
        var canceled = runtime.bus.postFromClient(event);
        if (!canceled) return -1;
        return typeof event.getExtraLife === 'function' ? event.getExtraLife() : (event.$extraLife || 0);
      } catch (error) {
        failure('ItemExpireEvent', error);
        return undefined;
      }
    };
    /* EntityItemPickupEvent — canceled blocks the pickup (-1). Forge's
     * ALLOW==1 force-pickup branch (bypass the inventory-full check) is not
     * threaded here; ALLOW behaves as DEFAULT. */
    C.onItemPickup = function (itemEntity, player) {
      try {
        var event = runtime.makeEvent('net.minecraftforge.event.entity.player.EntityItemPickupEvent', {
          entity: player, item: itemEntity
        });
        var canceled = runtime.bus.postFromClient(event);
        if (canceled) return -1;
        var result = event.getResult ? event.getResult() : null;
        var name = result && (result.$enumName || result);
        return name === 'ALLOW' ? 1 : 0;
      } catch (error) {
        failure('EntityItemPickupEvent', error);
        return undefined;
      }
    };
    /* PlayerDropsEvent — runs after the death-drop capture window: a
     * canceled post destroys the captured items, otherwise they are
     * re-spawned through dropItemAndGetStack like ForgeEventFactory.
     * On failure returns undefined so the call site falls back to the
     * vanilla re-spawn loop (items are never lost). */
    C.onPlayerDrops = function (player, cause, drops, recentlyHit) {
      try {
        var event = runtime.makeEvent('net.minecraftforge.event.entity.player.PlayerDropsEvent', {
          entity: player, source: cause, drops: drops, recentlyHit: recentlyHit ? true : false
        });
        if (runtime.bus.postFromClient(event)) return 0;
        for (var i = 0; i < drops.length; i++) {
          player.$dropItemAndGetStack(drops[i]);
        }
        return 0;
      } catch (error) {
        failure('PlayerDropsEvent', error);
        return undefined;
      }
    };
    /* ItemTossEvent — ForgeHooks.onPlayerTossEvent: the toss runs with
     * captureDrops on (so nothing spawns yet), the event may cancel it
     * (return null), otherwise the EntityItem is spawned server-side.
     * Returns undefined when the event class is missing so the call site
     * keeps the vanilla dropItem path. */
    C.onPlayerToss = function (player, item, includeName) {
      try {
        player.$captureDrops = 1;
        player.$capturedDrops = [];
        var ret = player.$dropItem(item, 0, includeName ? 1 : 0);
        player.$captureDrops = 0;
        player.$capturedDrops = [];
        if (ret === undefined || ret === null) return null;
        var event = runtime.makeEvent('net.minecraftforge.event.entity.item.ItemTossEvent', {
          entity: player, entityItem: ret
        });
        if (runtime.bus.postFromClient(event)) return null;
        var drop = typeof event.getEntityItem === 'function' ? event.getEntityItem() : event.$entityItem;
        if (!player.$world0.$isRemote) player.$world0.$spawnEntityInWorld(drop);
        return drop;
      } catch (error) {
        failure('ItemTossEvent', error);
        return undefined;
      }
    };
    /* WorldTypeEvent.InitBiomeGens — the payload copies the incoming
     * GenLayer[] and a mod may swap in replacements; the result is handed
     * back in the array shape the ctor unpacks (.data indexing). */
    C.initBiomeGens = function (worldType, seed, original) {
      try {
        var event = runtime.makeEvent('net.minecraftforge.event.terraingen.WorldTypeEvent$InitBiomeGens', { worldType: worldType, seed: seed, original: original });
        /* makeEvent copies init fields onto a no-arg instance, so the payload
         * ctor layers derivation never runs — provide the same default the
         * ctor would (a shallow copy of the incoming GenLayer[]) before mods
         * post, and keep the array shape the BiomeProvider ctor unpacks. */
        if (event.layers === undefined) {
          var src = original && original.data !== undefined ? original.data : original;
          var layers = src && typeof src.slice === 'function' ? src.slice() : src;
          try {
            Object.defineProperty(layers, '$javaClass', { value: 'net.minecraft.world.gen.layer.GenLayer[]' });
          } catch (e5) { /* frozen or primitive — skip */ }
          event.layers = layers;
        }
        runtime.bus.postFromClient(event);
        var out = event.getNewBiomeGens();
        return out && out.data !== undefined ? out : { data: out };
      } catch (error) {
        failure('WorldTypeEvent$InitBiomeGens', error);
        return original;
      }
    };
    C.onCreateWorldSpawn = function (world, settings) {

      return post('net.minecraftforge.event.world.WorldEvent$CreateSpawnPosition', {
        world: world, settings: settings
      });
    };
    function collisionEvent(world, entity, aabb, boxes) {
      return post('net.minecraftforge.event.world.GetCollisionBoxesEvent', {
        world: world, entity: entity, aabb: aabb, boxes: boxes
      });
    }
    C.postCollisionBoxes = function (world, entity, aabb, boxes) {
      collisionEvent(world, entity, aabb, boxes);
    };
    C.gatherCollisionBoxes = function (world, entity, aabb, boxes) {
      collisionEvent(world, entity, aabb, boxes);
      try {
        return ju_AbstractCollection_isEmpty(boxes) ? true : false;
      } catch (error) {
        failure('GetCollisionBoxesEvent', error);
        return boxes && boxes.$size4 === 0;
      }
    };

    /* EntityPlaceEvent: Forge constructs a BlockSnapshot at the mayPlace call
     * site and the contract queries it through ctx.call — the adapter carries
     * getWorld/getPos/getReplacedBlock, which the runtime's receiver dispatch
     * answers directly. The event's world/pos/state are supplied alongside the
     * snapshot so the getters read the same values Forge's factory computes.
     * The player gate lives at the call site: Forge only fires this for
     * non-player placers (worldgen, fluids, pistons). */
    C.onBlockPlace = function (world, placer, pos, state, facing, against) {
      try {
        const adapters = runtime.hostedServices && runtime.hostedServices.worldHostAdapters;
        const Snapshot = adapters && adapters.BlockSnapshot;
        if (!Snapshot) return undefined;
        const snapshot = new Snapshot(world, pos, state);
        const event = runtime.makeEvent('net.minecraftforge.event.world.BlockEvent$EntityPlaceEvent', {
          snapshot, against, entity: placer, world, pos, state
        });
        return runtime.bus.postFromClient(event) ? true : undefined;
      } catch (error) {
        failure('EntityPlaceEvent', error);
        return undefined;
      }
    };
    /* TimeTracker samples are opt-in: trackStart/trackEnd do nothing until a
     * tracker is enabled (the /forge timings command), so the vanilla tick
     * path stays untouched while the hooks remain live for mods that read
     * the timing data. */
    C.trackTick = function (kind, phase, object) {
      try {
        if (runtime.trackTick) runtime.trackTick(kind, phase, object);
      } catch (error) {
        failure('TimeTracker', error);
      }
    };
    return {
      joins: 'EntityJoinWorldEvent', sound: 'PlaySoundAtEntityEvent',
      notify: 'NeighborNotifyEvent', explosion: 'ExplosionEvent.Start',
      canUpdate: 'CanUpdate', collision: 'GetCollisionBoxesEvent'
    };
  };

  /* Entity-side events, spec'd from Forge's Entity/EntityLivingBase/
   * EntityPlayer/EntityItem patches: each bridge answers only what the patch's
   * own line does with the event — a cancel boolean, or the replacement
   * values ForgeHooks writes back into the method's arguments. A listener
   * that throws is recorded on the run report instead of thrown, and the
   * fallback on error is the vanilla value, so a bad handler can never cancel
   * or zero out a tick it did not decide about. */
  C.installForgeEntityEvents = function (runtime) {
    C.__forgejsEntityEvents = 1;
    var LIVING = 'net.minecraftforge.event.entity.living.';
    function failure(type, error) {
      var report = window.__forgejsRun;
      if (report) {
        report.worldEventErrors = report.worldEventErrors || {};
        report.worldEventErrors[type] = String((error && error.message) || error);
      }
    }
    function canceled(type, fields) {
      try {
        return runtime.bus.postFromClient(runtime.makeEvent(type, fields));
      } catch (error) {
        failure(type, error);
        return false;
      }
    }
    C.onLivingAttack = function (entity, source, amount) {
      return canceled(LIVING + 'LivingAttackEvent', { entity: entity, source: source, amount: amount });
    };
    C.onLivingDeath = function (entity, source) {
      return canceled(LIVING + 'LivingDeathEvent', { entity: entity, source: source });
    };
    C.onLivingUpdate = function (entity) {
      return canceled(LIVING + 'LivingUpdateEvent', { entity: entity });
    };
    /* LivingEquipmentChangeEvent: fired from the equipment-sync path after
     * the tracking packet; fields match the live() spec (entity, slot,
     * from, to) and the event is not cancelable. */
    C.onLivingEquipmentChange = function (entity, slot, from, to) {
      return canceled(LIVING + 'LivingEquipmentChangeEvent', {
        entity: entity, slot: slot, from: from, to: to
      });
    };

    /* LivingEntityUseItemEvent$Tick: posted from updateActiveHand's use tick
     * with the running duration. A cancel returns -1 so the method stops the
     * use, and a listener's setDuration rewrites the count it decrements
     * next — the payload assigns the returned number back. */
    C.onItemUseTick = function (entity, stack, count) {
        try {
            var event = runtime.makeEvent(LIVING + 'LivingEntityUseItemEvent$Tick', {
                entity: entity, item: stack, duration: count
            });
            if (runtime.bus.postFromClient(event)) return -1;
            return typeof event.getDuration === 'function' ? event.getDuration() : count;
        } catch (error) {
            failure('LivingEntityUseItemEvent$Tick', error);
            return count;
        }
    };
    /* PlayerEvent.ItemPickupEvent (fml gameevent): posted after the clone is
     * shrunk to the amount actually added. The pickup already happened, so a
     * listener can only observe — posting errors are recorded, never thrown. */
    C.onPlayerItemPickup = function (player, itemEntity, clone) {
        try {
            runtime.bus.postFromClient(runtime.makeEvent(
                'net.minecraftforge.fml.common.gameevent.PlayerEvent$ItemPickupEvent', {
                    entity: player, pickedUp: itemEntity, stack: clone
                }));
        } catch (error) {
            failure('PlayerEvent$ItemPickupEvent', error);
        }
    };
    /* ForgeHooks.canContinueUsing: updateActiveHand replaces the active stack
     * with the held stack when the item says the use may continue. The default
     * matches Item.canContinueUsing (oldStack.equals(newStack)): same item,
     * size, damage and tag reference — pure accessors, so this never suspends. */
    C.canContinueUsing = function (from, to) {
        if (!from || !to) return false;
        try {
            var empty = nmi_ItemStack_func_190926_b;
            if (typeof empty === 'function' && (empty(from) || empty(to))) return false;
            var getItem = nmi_ItemStack_getItem;
            var itemFrom = typeof getItem === 'function' ? getItem(from) : null;
            var itemTo = typeof getItem === 'function' ? getItem(to) : null;
            if (itemFrom && typeof itemFrom.$canContinueUsing === 'function')
                return !!itemFrom.$canContinueUsing(from, to);
            if (itemFrom !== itemTo) return false;
            var size = nmi_ItemStack_func_190916_E;
            var meta = nmi_ItemStack_getItemDamage;
            if (typeof size === 'function' && size(from) !== size(to)) return false;
            if (typeof meta === 'function' && meta(from) !== meta(to)) return false;
            var tags = nmi_ItemStack_getTagCompound;
            if (typeof tags === 'function' && tags(from) !== tags(to)) return false;
            return true;
        } catch (error) {
            failure('ForgeHooks.canContinueUsing', error);
            return false;
        }
    };
    /* ForgeHooks.onBlockBreakEvent: tryHarvestBlock posts BreakEvent before it
     * touches the world. The pre-cancel arms mirror Forge (creative destroy
     * veto, spectator, deny-edit without a destroying tool), the exp mirrors
     * the BreakEvent constructor (the block's getExpDrop with the held tool's
     * Fortune), and a cancel answers -1 so the harvest stops. getBlockState
     * ran payload-side, so nothing here can suspend. */
    /* Forge ForgeHooks.onLeftClickBlock(player, pos, face, hitVec). The payload
     * has no reach attribute or rayTraceEyeHitVec, so hit is null (Forge's own
     * rayTrace may return null too); Result identity comes from runtime.ENUMS. */
    C.onLeftClickBlock = function (player, pos, face) {
        try {
            var RESULT = runtime.ENUMS && runtime.ENUMS['net.minecraftforge.fml.common.eventhandler.Event$Result'];
            var DEF = RESULT ? RESULT.DEFAULT : null;
            var DENY = RESULT ? RESULT.DENY : null;
            var event = runtime.makeEvent('net.minecraftforge.event.entity.player.PlayerInteractEvent$LeftClickBlock', {
                entity: player,
                hand: typeof nmu_EnumHand_MAIN_HAND !== 'undefined' ? nmu_EnumHand_MAIN_HAND : null,
                pos: pos, face: face, hit: null,
                useBlock: DEF, useItem: DEF, deny: DENY,
                cancellation: typeof nmu_EnumActionResult_PASS !== 'undefined' ? nmu_EnumActionResult_PASS : null
            });
            var canceled = runtime.bus.postFromClient(event);
            return {
                canceled: !!canceled,
                useBlockDenied: DENY !== null && event.useBlock === DENY,
                useItemDenied: DENY !== null && event.useItem === DENY
            };
        } catch (error) {
            failure('LeftClickBlock', error);
            return { canceled: false, useBlockDenied: false, useItemDenied: false };
        }
    };
    /* Forge ForgeHooks.onRightClickItem(player, stack, hand) — RightClickItem is
     * cancelable only; a cancel returns the event's cancellationResult (PASS). */
    C.onRightClickItem = function (player, hand) {
        try {
            var PASS = typeof nmu_EnumActionResult_PASS !== 'undefined' ? nmu_EnumActionResult_PASS : null;
            var event = runtime.makeEvent('net.minecraftforge.event.entity.player.PlayerInteractEvent$RightClickItem', {
                entity: player, hand: hand, pos: null, face: null, cancellation: PASS
            });
            var canceled = runtime.bus.postFromClient(event);
            return { canceled: !!canceled, cancellationResult: event.cancellation || PASS };
        } catch (error) {
            failure('RightClickItem', error);
            return { canceled: false, cancellationResult: null };
        }
    };
    /* Forge ForgeHooks.onRightClickBlock(player, hand, pos, face, hitVec). hit is
     * null (no reach attribute yet); Result identity comes from runtime.ENUMS. */
    C.onRightClickBlock = function (player, hand, pos, face, hit) {
        try {
            var RESULT = runtime.ENUMS && runtime.ENUMS['net.minecraftforge.fml.common.eventhandler.Event$Result'];
            var DEF = RESULT ? RESULT.DEFAULT : null;
            var DENY = RESULT ? RESULT.DENY : null;
            var ALLOW = RESULT ? RESULT.ALLOW : null;
            var PASS = typeof nmu_EnumActionResult_PASS !== 'undefined' ? nmu_EnumActionResult_PASS : null;
            var event = runtime.makeEvent('net.minecraftforge.event.entity.player.PlayerInteractEvent$RightClickBlock', {
                entity: player, hand: hand, pos: pos, face: face, hit: hit,
                useBlock: DEF, useItem: DEF, deny: DENY, cancellation: PASS
            });
            var canceled = runtime.bus.postFromClient(event);
            return {
                canceled: !!canceled,
                cancellationResult: event.cancellation || PASS,
                useBlockDenied: DENY !== null && event.useBlock === DENY,
                useBlockAllowed: ALLOW !== null && event.useBlock === ALLOW,
                useItemDenied: DENY !== null && event.useItem === DENY,
                useItemAllowed: ALLOW !== null && event.useItem === ALLOW
            };
        } catch (error) {
            failure('RightClickBlock', error);
            return { canceled: false, cancellationResult: null, useBlockDenied: false,
                useBlockAllowed: false, useItemDenied: false, useItemAllowed: false };
        }
    };
    /* Forge EntityMinecart.func_184230_a (EntityMinecart.java.patch): every
     * cart type's processInitialInteract opens with a cancellable
     * MinecartInteractEvent; a true answer means "handled, use the stack". */
    C.onMinecartInteract = function (minecart, player, hand) {
        try {
            var event = runtime.makeEvent('net.minecraftforge.event.entity.minecart.MinecartInteractEvent', {
                entity: minecart, player: player, hand: hand
            });
            var canceled = runtime.bus.postFromClient(event);
            return !!canceled;
        } catch (error) {
            failure('MinecartInteract', error);
            return false;
        }
    };
    /* Forge EntityMinecart.applyEntityCollision (EntityMinecart.java.patch
     * hunk15): MinecartCollisionEvent posts before the handler short-circuit.
     * Forge ignores the post result there, so this returns false always. */
    C.onMinecartCollision = function (minecart, collider) {
        try {
            var event = runtime.makeEvent('net.minecraftforge.event.entity.minecart.MinecartCollisionEvent', {
                entity: minecart, collider: collider
            });
            runtime.bus.postFromClient(event);
        } catch (error) {
            failure('MinecartCollision', error);
        }
        return false;
    };
    /* Forge EntityMinecart.onUpdate tail (hunk6): MinecartUpdateEvent carries
     * the current rail position — cart coords floored, dropped one block when
     * a rail sits underfoot (Forge getCurrentRailPosition). Not Cancelable. */
    C.onMinecartUpdate = function (minecart) {
        try {
            var world = minecart.$world0;
            var x = Math.floor(minecart.$posX);
            var y = Math.floor(minecart.$posY);
            var z = Math.floor(minecart.$posZ);
            var below = new nmum_BlockPos();
            nmum_BlockPos__init_1(below, x, y - 1, z);
            var onRail = nmb_BlockRailBase_isRailBlock(world, below);
            if ($rt_suspending()) return false;
            if (onRail) y = y - 1;
            var pos = new nmum_BlockPos();
            nmum_BlockPos__init_1(pos, x, y, z);
            var event = runtime.makeEvent('net.minecraftforge.event.entity.minecart.MinecartUpdateEvent', {
                entity: minecart, pos: pos
            });
            runtime.bus.postFromClient(event);
        } catch (error) {
            failure('MinecartUpdate', error);
        }
        return false;
    };
    C.onBlockBreakEvent = function (world, gameType, player, pos, state) {
        try {
            var held = nme_EntityLivingBase_getHeldItemMainhand(player);
            var empty = nmi_ItemStack_func_190926_b(held);
            var creative = nmw_GameType_isCreative(gameType);
            var preCancel = false;
            if (creative && !empty) {
                var heldItem = nmi_ItemStack_getItem(held);
                var canDestroyCreative = true;
                if (heldItem && typeof heldItem.$canDestroyBlockInCreative === 'function')
                    canDestroyCreative = !!heldItem.$canDestroyBlockInCreative(world, pos, held, player);
                if (!canDestroyCreative) preCancel = true;
            }
            if (gameType === nmw_GameType_ADVENTURE || gameType === nmw_GameType_SPECTATOR) {
                if (gameType === nmw_GameType_SPECTATOR) preCancel = true;
                if (!nmep_EntityPlayer_isAllowEdit(player)) {
                    if (empty || !nmi_ItemStack_canDestroy(held, state.$block)) preCancel = true;
                }
            }
            var fortune = 0;
            try {
                fortune = nme_EnchantmentHelper_getEnchantmentLevel(nmi_Enchantments_FORTUNE, held);
            } catch (error) {
                failure('BreakEvent.fortune', error);
            }
            var exp = 0;
            if (state && state.$block && typeof state.$block.$getExpDrop === 'function')
                exp = state.$block.$getExpDrop(state, world, pos, fortune) | 0;
            var event = runtime.makeEvent('net.minecraftforge.event.world.BlockEvent$BreakEvent', {
                world: world, pos: pos, state: state, entity: player, exp: exp
            });
            if (preCancel) event.setCanceled(true);
            if (runtime.bus.postFromClient(event)) return -1;
            return typeof event.getExpToDrop === 'function' ? event.getExpToDrop() : exp;
        } catch (error) {
            failure('BlockEvent$BreakEvent', error);
            return 0;
        }
    };

    /* PlayerTickEvent: posted at EntityPlayer tick entry / exit (non-cancelable). */
    C.firePlayerTick = function (phase, player) {
        try {
            var TICK = 'net.minecraftforge.fml.common.gameevent.TickEvent$';
            return runtime.bus.postFromClient(runtime.makeEvent(TICK + 'PlayerTickEvent', {
                type: runtime.ENUMS[TICK + 'Type'].PLAYER,
                side: runtime.SIDE.CLIENT,
                phase: runtime.ENUMS[TICK + 'Phase'][phase],
                player: player
            }));
        } catch (error) {
            failure('PlayerTickEvent', error);
            return false;
        }
    };
    /* PlayerDestroyItemEvent: posted just before the stack is destroyed. */
    C.onPlayerDestroyItem = function (player, stack, hand) {
        return canceled('net.minecraftforge.event.entity.player.PlayerDestroyItemEvent', {
            entity: player, original: stack, hand: hand
        });
    };
    /* EntityInteractSpecific first, then EntityInteract; returns the
     * cancellation result when either event cancels, null to proceed. */
    C.onInteractEntity = function (player, entity, hand) {
        try {
            var pass = {
                entity: player, player: player, hand: hand, face: null,
                pos: entity ? nmum_BlockPos__init_0(entity.$posX, entity.$posY, entity.$posZ) : null,
                target: entity, local: null,
                cancellation: typeof nmu_EnumActionResult_PASS !== 'undefined' ? nmu_EnumActionResult_PASS : null
            };
            var specific = runtime.makeEvent('net.minecraftforge.event.entity.player.PlayerInteractEvent$EntityInteractSpecific', pass);
            if (runtime.bus.postFromClient(specific))
                return typeof specific.getCancellationResult === 'function' ? specific.getCancellationResult() : specific.cancellation;
            var interact = runtime.makeEvent('net.minecraftforge.event.entity.player.PlayerInteractEvent$EntityInteract', pass);
            if (runtime.bus.postFromClient(interact))
                return typeof interact.getCancellationResult === 'function' ? interact.getCancellationResult() : interact.cancellation;
            return null;
        } catch (error) {
            failure('EntityInteract', error);
            return null;
        }
    };
    /* PlayerEvent$NameFormat: returns the replacement username, or undefined
     * so the call site keeps the vanilla string. */
    C.getPlayerDisplayName = function (player, username) {
        try {
            var event = runtime.makeEvent('net.minecraftforge.event.entity.player.PlayerEvent$NameFormat', {
                entity: player, username: username, displayname: username
            });
            runtime.bus.postFromClient(event);
            var out = typeof event.getDisplayname === 'function' ? event.getDisplayname() : event.displayname;
            return typeof out === 'string' ? out : username;
        } catch (error) {
            failure('PlayerEvent$NameFormat', error);
            return undefined;
        }
    };
    C.onLivingHeal = function (entity, amount) {
      try {
        var event = runtime.makeEvent(LIVING + 'LivingHealEvent', { entity: entity, amount: amount });
        if (runtime.bus.postFromClient(event)) return 0;
        return event.getAmount();
      } catch (error) {
        failure('LivingHealEvent', error);
        return amount;
      }
    };
    C.onLivingHurt = function (entity, source, amount) {
      try {
        var event = runtime.makeEvent(LIVING + 'LivingHurtEvent', { entity: entity, source: source, amount: amount });
        if (runtime.bus.postFromClient(event)) return 0;
        return event.getAmount();
      } catch (error) {
        failure('LivingHurtEvent', error);
        return amount;
      }
    };
    C.onLivingDamage = function (entity, source, amount) {
      try {
        var event = runtime.makeEvent(LIVING + 'LivingDamageEvent', { entity: entity, source: source, amount: amount });
        if (runtime.bus.postFromClient(event)) return 0;
        return event.getAmount();
      } catch (error) {
        failure('LivingDamageEvent', error);
        return amount;
      }
    };
    /* null means the event canceled the fall / the knockback — the call site
     * returns without touching the vanilla arguments; anything else carries
     * the two or three values ForgeHooks writes back. */
    C.onLivingFall = function (entity, distance, multiplier) {
      try {
        var event = runtime.makeEvent(LIVING + 'LivingFallEvent', {
          entity: entity, distance: distance, damageMultiplier: multiplier
        });
        if (runtime.bus.postFromClient(event)) return null;
        return [event.getDistance(), event.getDamageMultiplier()];
      } catch (error) {
        failure('LivingFallEvent', error);
        return [distance, multiplier];
      }
    };
    C.onLivingKnockBack = function (entity, attacker, strength, ratioX, ratioZ) {
      try {
        var event = runtime.makeEvent(LIVING + 'LivingKnockBackEvent', {
          entity: entity, Attacker: attacker, Strength: strength, RatioX: ratioX, RatioZ: ratioZ,
          originalStrength: strength, originalRatioX: ratioX, originalRatioZ: ratioZ
        });
        if (runtime.bus.postFromClient(event)) return null;
        return [event.getStrength(), event.getRatioX(), event.getRatioZ()];
      } catch (error) {
        failure('LivingKnockBackEvent', error);
        return [strength, ratioX, ratioZ];
      }
    };
    /* not cancelable: the post is all the patch does */
    C.onLivingJump = function (entity) {
      try {
        runtime.bus.postFromClient(runtime.makeEvent(LIVING + 'LivingJumpEvent', { entity: entity }));
      } catch (error) {
        failure('LivingJumpEvent', error);
      }
    };
    C.onStruckByLightning = function (entity, lightning) {
      return canceled('net.minecraftforge.event.entity.EntityStruckByLightningEvent', {
        entity: entity, lightning: lightning
      });
    };
    C.onAttackEntity = function (player, target) {
      return canceled('net.minecraftforge.event.entity.player.AttackEntityEvent', {
        entity: player, target: target
      });
    };
    C.onItemPickup = function (item, player) {
      return canceled('net.minecraftforge.event.entity.player.EntityItemPickupEvent', {
        entity: player, item: item
      });
    };
    /* PotionEvent family: the five posts Forge fires from EntityLivingBase.
     * Expiry and Added are not cancelable, so the post is all the patch
     * needs; Remove cancels the removal; Applicable answers a Result;
     * ColorCalculation hands back the (possibly edited) color and flag. */
    C.onPotionExpiry = function (entity, effect) {
      try {
        runtime.bus.postFromClient(runtime.makeEvent(LIVING + 'PotionEvent$PotionExpiryEvent', {
          entity: entity, effect: effect
        }));
      } catch (error) {
        failure('PotionExpiryEvent', error);
      }
    };
    C.onPotionAdd = function (entity, oldEffect, newEffect) {
      try {
        runtime.bus.postFromClient(runtime.makeEvent(LIVING + 'PotionEvent$PotionAddedEvent', {
          entity: entity, effect: newEffect, oldEffect: oldEffect
        }));
      } catch (error) {
        failure('PotionAddedEvent', error);
      }
    };
    C.onPotionRemove = function (entity, effect, potion) {
      try {
        var live = effect;
        if ((live === undefined || live === null) && potion !== undefined && potion !== null
            && entity !== undefined && entity !== null && typeof entity.$getActivePotionEffect === 'function')
          live = entity.$getActivePotionEffect(potion);
        return canceled(LIVING + 'PotionEvent$PotionRemoveEvent', {
          entity: entity, effect: live === undefined ? null : live,
          potion: potion !== undefined && potion !== null ? potion : (live && live.$potion)
        });
      } catch (error) {
        failure('PotionRemoveEvent', error);
        return false;
      }
    };
    C.onPotionApplicable = function (entity, effect) {
      try {
        var event = runtime.makeEvent(LIVING + 'PotionEvent$PotionApplicableEvent', {
          entity: entity, effect: effect
        });
        runtime.bus.postFromClient(event);
        var result = event.getResult ? event.getResult() : null;
        var name = result && (result.$enumName || result);
        return name === 'ALLOW' ? 'ALLOW' : (name === 'DENY' ? 'DENY' : undefined);
      } catch (error) {
        failure('PotionApplicableEvent', error);
        return undefined;
      }
    };
    C.onPotionColor = function (entity, color, hideParticle, effects) {
      try {
        var hidden = hideParticle === true
          || (hideParticle !== undefined && hideParticle !== null
              && (hideParticle.$value1 === 1 || hideParticle.$value1 === true));
        var event = runtime.makeEvent(LIVING + 'PotionColorCalculationEvent', {
          entity: entity, color: color, hideParticle: hidden, effectList: effects
        });
        runtime.bus.postFromClient(event);
        var newColor = typeof event.getColor === 'function' ? event.getColor() : event.$color;
        var newHidden = typeof event.areParticlesHidden === 'function' ? event.areParticlesHidden() : event.$hideParticle;
        return [typeof newColor === 'number' ? newColor : color, !!newHidden];
      } catch (error) {
        failure('PotionColorCalculationEvent', error);
        return undefined;
      }
    };
    /* Entity-side posts from the Entity patch: EntityConstructing is
     * fire-and-forget at ctor end, EntityMountEvent answers canceled for
     * both mount directions, LivingDropsEvent re-spawns the captured
     * items unless a listener cancels — returning undefined (bridge
     * missing or listener error) lets the call site's local while-pop
     * loop re-spawn, so a drop is never lost. */
    C.onEntityConstructing = function (entity) {
      try {
        runtime.bus.postFromClient(runtime.makeEvent('net.minecraftforge.event.entity.EntityEvent$EntityConstructing', {
          entity: entity
        }));
      } catch (error) {
        failure('EntityConstructing', error);
      }
    };
    C.canMountEntity = function (entity, mount, isMount) {
      return canceled('net.minecraftforge.event.entity.EntityMountEvent', {
        entity: entity, mount: mount, isMount: isMount ? true : false
      });
    };
    C.onLivingDrops = function (entity, source, drops, lootingLevel, recentlyHit) {
      try {
        var event = runtime.makeEvent(LIVING + 'LivingDropsEvent', {
          entity: entity, source: source, drops: drops, lootingLevel: lootingLevel,
          recentlyHit: recentlyHit ? true : false
        });
        if (runtime.bus.postFromClient(event)) return 0;
        for (var i = 0; i < drops.length; i++) {
          entity.$world0.$spawnEntityInWorld(drops[i]);
        }
        return 0;
      } catch (error) {
        failure('LivingDropsEvent', error);
        return undefined;
      }
    };
    /* batch21: capability surface for the decoded Entity/World provider
     * methods. The runtime posts AttachCapabilitiesEvent once per target
     * (WeakMap-cached) and answers from its dispatcher; a null dispatcher
     * reads as Forge's capabilities == null branch (false / null). */
    C.capabilityAttach = function (target, hint) {
      try {
        return runtime.capabilityDispatcher(target, hint);
      } catch (error) { failure('attachCapabilities', error); return null; }
    };
    C.capabilityHas = function (target, hint, cap, side) {
      try {
        var dispatcher = C.capabilityAttach(target, hint);
        return !!dispatcher && dispatcher.hasCapability(cap, side);
      } catch (error) { failure('hasCapability', error); return false; }
    };
    C.capabilityGet = function (target, hint, cap, side) {
      try {
        var dispatcher = C.capabilityAttach(target, hint);
        return dispatcher ? dispatcher.getCapability(cap, side) : null;
      } catch (error) { failure('getCapability', error); return null; }
    };
    C.writeEntityCaps = function (entity, compound) {
      try {
        var dispatcher = C.capabilityAttach(entity, 'net.minecraft.entity.Entity');
        if (dispatcher) nmn_NBTTagCompound_setTag(compound, $rt_str('ForgeCaps'), dispatcher.serializeNBT());
      } catch (error) { failure('ForgeCaps.write', error); }
    };
    C.readEntityCaps = function (entity, compound) {
      try {
        if (typeof nmn_NBTTagCompound_hasKey !== 'function' || !nmn_NBTTagCompound_hasKey(compound, $rt_str('ForgeCaps'))) return;
        var dispatcher = C.capabilityAttach(entity, 'net.minecraft.entity.Entity');
        if (dispatcher) dispatcher.deserializeNBT(nmn_NBTTagCompound_getTag(compound, $rt_str('ForgeCaps')));
      } catch (error) { failure('ForgeCaps.read', error); }
    };
    /* batch22: the instanceof IShearable test from ItemShears, as a duck-type
     * so neither realm needs the interface class in the payload: jar blocks
     * expose isShearable, payload installs expose $isShearable. */
    C.isShearableBlock = function (block) {
      try {
        if (!block) return false;
        return typeof block.isShearable === 'function' || typeof block.$isShearable === 'function';
      } catch (error) { failure('isShearable', error); return false; }
    };
    return {
      attack: 'LivingAttackEvent', hurt: 'LivingHurtEvent', damage: 'LivingDamageEvent',
      heal: 'LivingHealEvent', death: 'LivingDeathEvent', fall: 'LivingFallEvent',
      jump: 'LivingJumpEvent', update: 'LivingUpdateEvent', knockBack: 'LivingKnockBackEvent',
      struck: 'EntityStruckByLightningEvent', swing: 'AttackEntityEvent', pickup: 'EntityItemPickupEvent',
      potionAdded: 'PotionEvent$PotionAddedEvent', potionRemove: 'PotionEvent$PotionRemoveEvent',
      potionApplicable: 'PotionEvent$PotionApplicableEvent', potionExpiry: 'PotionEvent$PotionExpiryEvent',
      potionColor: 'PotionColorCalculationEvent', constructing: 'EntityEvent$EntityConstructing',
      mount: 'EntityMountEvent', drops: 'LivingDropsEvent'
    };
  };

  /* Block-side events, spec'd from Forge's block patches: each bridge
   * answers only what the patch's own line does with the event — a cancel
   * boolean, a replacement state, a writable drop chance — and the default
   * implementations reproduce Forge's own helpers (getDrops, canSustainPlant,
   * isFertile, beginLeavesDecay) from the vanilla primitives the decoded
   * client already has. A listener that throws is recorded on the run report
   * instead of thrown, and the fallback on error is the vanilla value, so a
   * bad handler can never cancel a tick it did not decide about. */
  C.installForgeBlockEvents = function (runtime) {
    C.__forgejsBlockEvents = 1;
    var BLOCK = 'net.minecraftforge.event.world.BlockEvent$';
    function failure(type, error) {
      var report = window.__forgejsRun;
      if (report) {
        report.worldEventErrors = report.worldEventErrors || {};
        report.worldEventErrors[type] = String((error && error.message) || error);
      }
    }
    function post(type, fields) {
      try {
        return runtime.bus.postFromClient(runtime.makeEvent(type, fields));
      } catch (error) {
        failure(type, error);
        return false;
      }
    }
    /* hasResult events (CropGrow.Pre, CreateFluidSource): ForgeHooks reads
     * the post result first and then the event's own DENY/ALLOW verdict. */
    function verdict(event, canceled, def) {
      if (canceled) return false;
      var result = event.getResult ? event.getResult() : null;
      var name = result && (result.$enumName || result);
      if (name === 'DENY') return false;
      if (name === 'ALLOW') return true;
      return !!def;
    }

    /* harvestBlock threads the harvester through the fortune path so
     * prepareHarvest can name it in HarvestDropsEvent, exactly like Forge's
     * ThreadLocal harvesters field. */
    C.setHarvester = function (player) {
      C.__blockHarvester = player;
    };
    /* Forge's Block.getDrops: quantityDropped -> getItemDropped stacks, then
     * HarvestDropsEvent over the list (mods may mutate it) with the chance the
     * event hands back. Returns null only when the vanilla path must stand. */
    C.prepareHarvest = function (block, world, pos, state, fortune, chance) {
      try {
        var rand = world.$rand;
        /* Forge's PistonMoving.getDrops resolves through the pushed block's
         * TE; the event then runs over that block's list. No TE, no drops. */
        var target = block, tstate = state;
        if (block instanceof nmb_BlockPistonMoving) {
          var te = nmb_BlockPistonMoving_getTilePistonAt(block, world, pos);
          if ($rt_suspending()) return null;
          if (!te) return null;
          tstate = te.$pistonState;
          if (!tstate) return null;
          target = tstate.$block;
        }
        var override = C.getDropsOverride(target, world, pos, tstate, fortune);
        if ($rt_suspending()) return null;
        var drops = override || ju_ArrayList__init_();
        var count = 0;
        if (override) {
          count = drops.$size0;
        } else {
          count = target.$quantityDroppedWithBonus(fortune, rand);
          if ($rt_suspending()) return null;
          for (var i = 0; i < count; i++) {
            var item = target.$getItemDropped(tstate, rand, fortune);
            if ($rt_suspending()) return null;
            if (item != null && item !== nmi_Items_AIR) {
              var stack = new nmi_ItemStack;
              nmi_ItemStack__init_0(stack, item, 1, target.$damageDropped(tstate));
              if ($rt_suspending()) return null;
              ju_ArrayList_add(drops, stack);
            }
          }
        }
        var event = runtime.makeEvent(BLOCK + 'HarvestDropsEvent', {
          world: world, pos: pos, state: tstate, fortune: fortune, chance: chance,
          drops: drops, harvester: C.__blockHarvester || null, silk: false
        });
        runtime.bus.postFromClient(event);
        return { drops: drops, chance: event.getDropChance ? event.getDropChance() : chance };
      } catch (error) {
        failure('HarvestDropsEvent', error);
        return null;
      }
    };
    /* Forge's fireBlockHarvesting: HarvestDropsEvent over a caller-built
     * list (the silk-touch path); undefined means the caller keeps its list. */
    C.fireHarvesting = function (drops, world, pos, state, fortune, chance, silk, harvester) {
      try {
        var event = runtime.makeEvent(BLOCK + 'HarvestDropsEvent', {
          world: world, pos: pos, state: state, fortune: fortune, chance: chance,
          drops: drops, harvester: harvester || null, silk: !!silk
        });
        runtime.bus.postFromClient(event);
        return drops;
      } catch (error) {
        failure('HarvestDropsEvent', error);
        return undefined;
      }
    };
    /* Forge's per-block getDrops overrides: nether wart's age/fortune
     * formula and melon stems' seed rolls, spec'd from the block patches.
     * null hands the vanilla quantityDropped/item loop back to prepareHarvest. */
    C.getDropsOverride = function (block, world, pos, state, fortune) {
      try {
        var rand = world.$rand;
        if (block instanceof nmb_BlockNetherWart) {
          nmb_BlockNetherWart_$callClinit();
          if ($rt_suspending()) return null;
          var ageState = nmbs_BlockStateContainer$StateImplementation_getValue(state, nmb_BlockNetherWart_AGE);
          if ($rt_suspending()) return null;
          var count = 1;
          if (ageState.$value >= 3) {
            count = 2 + nle_EaglercraftRandom_nextInt(rand, 3);
            if (fortune > 0) count = count + nle_EaglercraftRandom_nextInt(rand, fortune + 1);
          }
          var wartDrops = ju_ArrayList__init_();
          for (var i = 0; i < count; i++) {
            var stack = new nmi_ItemStack;
            nmi_ItemStack__init_(stack, nmi_Items_NETHER_WART);
            ju_ArrayList_add(wartDrops, stack);
          }
          return wartDrops;
        }
        if (block instanceof nmb_BlockStem) {
          nmb_BlockStem_$callClinit();
          if ($rt_suspending()) return null;
          var stemAge = nmbs_BlockStateContainer$StateImplementation_getValue(state, nmb_BlockStem_AGE);
          if ($rt_suspending()) return null;
          var seed = nmb_BlockStem_getSeedItem(block);
          if ($rt_suspending()) return null;
          var seedDrops = ju_ArrayList__init_();
          if (seed !== null) {
            for (var j = 0; j < 3; j++) {
              if (nle_EaglercraftRandom_nextInt(rand, 15) <= stemAge.$value) {
                var seedStack = new nmi_ItemStack;
                nmi_ItemStack__init_(seedStack, seed);
                ju_ArrayList_add(seedDrops, seedStack);
              }
            }
          }
          return seedDrops;
        }
        /* Forge's BlockTallGrass.getDrops: the grass-seed roll with
         * ForgeHooks.getGrassSeed's fortune sizing (one weighted entry). */
        if (block instanceof nmb_BlockTallGrass) {
          var tallDrops = ju_ArrayList__init_();
          if (nle_EaglercraftRandom_nextInt(rand, 8) === 0) {
            var tallSeed = new nmi_ItemStack;
            nmi_ItemStack__init_0(tallSeed, nmi_Items_WHEAT_SEEDS,
              1 + nle_EaglercraftRandom_nextInt(rand, fortune * 2 + 1), 0);
            ju_ArrayList_add(tallDrops, tallSeed);
          }
          return tallDrops;
        }
        /* BlockSnow's quantityDropped(state) override: layers + 1 snowballs. */
        if (block instanceof nmb_BlockSnow) {
          nmb_BlockSnow_$callClinit();
          if ($rt_suspending()) return null;
          var layerState = nmbs_BlockStateContainer$StateImplementation_getValue(state, nmb_BlockSnow_LAYERS);
          if ($rt_suspending()) return null;
          var snowDrops = ju_ArrayList__init_();
          var snowStack = new nmi_ItemStack;
          nmi_ItemStack__init_0(snowStack, nmi_Items_SNOWBALL, layerState.$value + 1, 0);
          ju_ArrayList_add(snowDrops, snowStack);
          return snowDrops;
        }
        /* BlockFlowerPot.getDrops: the pot through the vanilla loop plus the
         * plant the pot's TileEntity carries (breakBlock no longer spawns it). */
        if (block instanceof nmb_BlockFlowerPot) {
          var potDrops = ju_ArrayList__init_();
          var potCount = block.$quantityDroppedWithBonus(fortune, rand);
          if ($rt_suspending()) return null;
          for (var p = 0; p < potCount; p++) {
            var potItem = block.$getItemDropped(state, rand, fortune);
            if ($rt_suspending()) return null;
            if (potItem != null && potItem !== nmi_Items_AIR) {
              var potStack = new nmi_ItemStack;
              nmi_ItemStack__init_0(potStack, potItem, 1, block.$damageDropped(state));
              if ($rt_suspending()) return null;
              ju_ArrayList_add(potDrops, potStack);
            }
          }
          var potTe = nmb_BlockFlowerPot_getTileEntity(block, world, pos);
          if ($rt_suspending()) return null;
          if (potTe != null && potTe.$flowerPotItem != null) {
            var plantStack = new nmi_ItemStack;
            nmi_ItemStack__init_0(plantStack, potTe.$flowerPotItem, 1, potTe.$flowerPotData);
            ju_ArrayList_add(potDrops, plantStack);
          }
          return potDrops;
        }
        /* BlockPotato.getDrops: super's vanilla drops plus Forge's poison
         * roll (the roll moved out of dropBlockAsItemWithChance). */
        if (block instanceof nmb_BlockPotato) {
          var potaDrops = ju_ArrayList__init_();
          var potaCount = block.$quantityDroppedWithBonus(fortune, rand);
          if ($rt_suspending()) return null;
          for (var q = 0; q < potaCount; q++) {
            var potaItem = block.$getItemDropped(state, rand, fortune);
            if ($rt_suspending()) return null;
            if (potaItem != null && potaItem !== nmi_Items_AIR) {
              var potaStack = new nmi_ItemStack;
              nmi_ItemStack__init_0(potaStack, potaItem, 1, block.$damageDropped(state));
              if ($rt_suspending()) return null;
              ju_ArrayList_add(potaDrops, potaStack);
            }
          }
          var potaMax = nmb_BlockCrops_isMaxAge(block, state);
          if ($rt_suspending()) return null;
          if (potaMax && nle_EaglercraftRandom_nextInt(rand, 50) === 0) {
            var poisonStack = new nmi_ItemStack;
            nmi_ItemStack__init_(poisonStack, nmi_Items_POISONOUS_POTATO);
            if ($rt_suspending()) return null;
            ju_ArrayList_add(potaDrops, poisonStack);
          }
          return potaDrops;
        }
        /* BlockCocoa.getDrops: super's vanilla drops plus the brown-dye
         * rolls (age 2+ gives three, otherwise one). */
        if (block instanceof nmb_BlockCocoa) {
          var cocDrops = ju_ArrayList__init_();
          var cocCount = block.$quantityDroppedWithBonus(fortune, rand);
          if ($rt_suspending()) return null;
          for (var w = 0; w < cocCount; w++) {
            var cocItem = block.$getItemDropped(state, rand, fortune);
            if ($rt_suspending()) return null;
            if (cocItem != null && cocItem !== nmi_Items_AIR) {
              var cocStack = new nmi_ItemStack;
              nmi_ItemStack__init_0(cocStack, cocItem, 1, block.$damageDropped(state));
              if ($rt_suspending()) return null;
              ju_ArrayList_add(cocDrops, cocStack);
            }
          }
          nmb_BlockCocoa_$callClinit();
          if ($rt_suspending()) return null;
          var cocAgeState = nmbs_BlockStateContainer$StateImplementation_getValue(state, nmb_BlockCocoa_AGE);
          if ($rt_suspending()) return null;
          var cocJ = cocAgeState.$value >= 2 ? 3 : 1;
          nmi_EnumDyeColor_$callClinit();
          if ($rt_suspending()) return null;
          for (var c = 0; c < cocJ; c++) {
            var cocDye = new nmi_ItemStack;
            nmi_ItemStack__init_0(cocDye, nmi_Items_DYE, 1, nmi_EnumDyeColor_BROWN.$dyeDamage);
            if ($rt_suspending()) return null;
            ju_ArrayList_add(cocDrops, cocDye);
          }
          return cocDrops;
        }
        /* BlockBanner.getDrops: the banner its TileEntity carries, or a plain
         * banner — a full override with no super, exactly Forge's. */
        if (block instanceof nmb_BlockBanner) {
          var banTe = nmw_World_getTileEntity(world, pos);
          if ($rt_suspending()) return null;
          var banDrops = ju_ArrayList__init_();
          if (banTe instanceof nmt_TileEntityBanner) {
            var banStack = nmt_TileEntityBanner_func_190615_l(banTe);
            if ($rt_suspending()) return null;
            ju_ArrayList_add(banDrops, banStack);
          } else {
            var banPlain = new nmi_ItemStack;
            nmi_ItemStack__init_0(banPlain, nmi_Items_BANNER, 1, 0);
            if ($rt_suspending()) return null;
            ju_ArrayList_add(banDrops, banPlain);
          }
          return banDrops;
        }
        /* Forge's BlockLeaves.getDrops: the sapling roll at the leaf type's
         * chance plus the dropApple roll captured into the list — the body
         * the dropBlockAsItemWithChance override used to run inline. */
        if (block instanceof nmb_BlockLeaves) {
          var leafDrops = ju_ArrayList__init_();
          var leafChance = block.$getSaplingDropChance(state);
          if ($rt_suspending()) return null;
          if (fortune > 0) {
            leafChance = leafChance - (2 << fortune) | 0;
            if (leafChance < 10) leafChance = 10;
          }
          if (nle_EaglercraftRandom_nextInt(rand, leafChance) === 0) {
            var sapItem = block.$getItemDropped(state, rand, fortune);
            if ($rt_suspending()) return null;
            if (sapItem != null && sapItem !== nmi_Items_AIR) {
              var sapStack = new nmi_ItemStack;
              nmi_ItemStack__init_0(sapStack, sapItem, 1, block.$damageDropped(state));
              if ($rt_suspending()) return null;
              ju_ArrayList_add(leafDrops, sapStack);
            }
          }
          var appleChance = 200;
          if (fortune > 0) {
            appleChance = appleChance - (10 << fortune) | 0;
            if (appleChance < 40) appleChance = 40;
          }
          C.beginCaptureDrops();
          block.$dropApple(world, pos, state, appleChance);
          if ($rt_suspending()) return null;
          var appleDrops = C.endCaptureDrops();
          var appleN = ju_ArrayList_size(appleDrops);
          for (var leafI = 0; leafI < appleN; leafI++)
            ju_ArrayList_add(leafDrops, ju_ArrayList_get(appleDrops, leafI));
          return leafDrops;
        }
        /* Forge's BlockSkull.getDrops: the skull the tile entity carries with
         * its player profile — breakBlock's inline drop moved here, gated by
         * NODROP. No tile entity (broken and already removed) yields nothing,
         * which is what keeps the later harvest pass from double-dropping. */
        if (block instanceof nmb_BlockSkull) {
          nmb_BlockSkull_$callClinit();
          if ($rt_suspending()) return null;
          var skullNodrop = nmbs_BlockStateContainer$StateImplementation_getValue(state, nmb_BlockSkull_NODROP);
          if ($rt_suspending()) return null;
          if (skullNodrop.$value1) return ju_ArrayList__init_();
          var skullTe = nmw_World_getTileEntity(world, pos);
          if ($rt_suspending()) return null;
          if (!(skullTe instanceof nmt_TileEntitySkull)) return ju_ArrayList__init_();
          var skullDrops = ju_ArrayList__init_();
          var skullStack = nmb_BlockSkull_getItem(block, world, pos, state);
          if ($rt_suspending()) return null;
          if (skullTe.$skullType === 3 && skullTe.$playerProfile !== null) {
            var skullTag = new nmn_NBTTagCompound;
            nmn_NBTTagCompound__init_(skullTag);
            if ($rt_suspending()) return null;
            skullStack.$stackTagCompound = skullTag;
            var ownerTag = new nmn_NBTTagCompound;
            nmn_NBTTagCompound__init_(ownerTag);
            if ($rt_suspending()) return null;
            nmn_NBTUtil_writeGameProfile(ownerTag, skullTe.$playerProfile);
            if ($rt_suspending()) return null;
            nmn_NBTTagCompound_setTag(skullTag, 'SkullOwner', ownerTag);
            if ($rt_suspending()) return null;
          }
          ju_ArrayList_add(skullDrops, skullStack);
          return skullDrops;
        }
        return null;
      } catch (error) {
        failure('getDropsOverride', error);
        return null;
      }
    };
    /* captureDrops: BlockSnapshot.revert and leaves getDrops collect instead
     * of dropping; spawnAsEntity diverts the stack while the flag is set. */
    C.captureSpawn = function (stack) {
      if (!C.__captureDrops) return false;
      try {
        ju_ArrayList_add(C.__capturedDrops, stack);
        return true;
      } catch (error) {
        failure('captureDrops', error);
        return false;
      }
    };
    C.beginCaptureDrops = function () {
      C.__capturedDrops = ju_ArrayList__init_();
      C.__captureDrops = true;
      return C.__capturedDrops;
    };
    C.endCaptureDrops = function () {
      C.__captureDrops = false;
      var out = C.__capturedDrops;
      C.__capturedDrops = null;
      return out;
    };
    /* Forge's 4-arg canSilkHarvest wraps the vanilla silk check with
     * silk_check_state; the vanilla no-arg answer is the default. */
    C.canSilkHarvest = function (block, world, pos, state, player) {
      try {
        return block.$canSilkHarvest();
      } catch (error) {
        failure('canSilkHarvest', error);
        return undefined;
      }
    };
    /* Silk path: the drop goes through HarvestDropsEvent(silk, chance 1.0)
     * before it spawns, and mods may add stacks for the loop to spawn. */
    C.silkHarvest = function (world, pos, state, itemstack, player) {
      try {
        var drops = ju_ArrayList__init_();
        if (itemstack && !nmi_ItemStack_func_190926_b(itemstack)) ju_ArrayList_add(drops, itemstack);
        var event = runtime.makeEvent(BLOCK + 'HarvestDropsEvent', {
          world: world, pos: pos, state: state, fortune: 0, chance: 1.0,
          drops: drops, harvester: player, silk: true
        });
        runtime.bus.postFromClient(event);
        var out = [];
        for (var i = 0; i < drops.$size0; i++) out.push(ju_ArrayList_get(drops, i));
        return out;
      } catch (error) {
        failure('HarvestDropsEvent', error);
        return null;
      }
    };
    /* ForgeHooks.onFarmlandTrample: post FarmlandTrampleEvent carrying dirt's
     * default state; a cancel keeps the farmland. */
    C.farmlandTrampleCanceled = function (world, pos, distance, entity) {
      try {
        return post(BLOCK + 'FarmlandTrampleEvent', {
          world: world, pos: pos, state: nmi_Blocks_DIRT.$defaultBlockState,
          distance: distance, entity: entity
        });
      } catch (error) {
        failure('FarmlandTrampleEvent', error);
        return false;
      }
    };
    /* ForgeHooks.onCropsGrowPre / onCropsGrowPost. */
    C.cropsGrowPre = function (world, pos, state, def) {
      try {
        var event = runtime.makeEvent(BLOCK + 'CropGrowEvent$Pre', { world: world, pos: pos, state: state });
        return verdict(event, runtime.bus.postFromClient(event), def);
      } catch (error) {
        failure('CropGrowEvent.Pre', error);
        return !!def;
      }
    };
    C.cropsGrowPost = function (world, pos, original, state) {
      try {
        runtime.bus.postFromClient(runtime.makeEvent(BLOCK + 'CropGrowEvent$Post', {
          world: world, pos: pos, original: original, state: state
        }));
      } catch (error) {
        failure('CropGrowEvent.Post', error);
      }
    };
    /* ForgeEventFactory.onTrySpawnPortal: the event reads the state at the
     * fire's own position, as Forge's factory does. */
    C.portalSpawnCanceled = function (world, pos, size) {
      try {
        var state = nmw_World_getBlockState(world, pos);
        if ($rt_suspending()) return false;
        return post(BLOCK + 'PortalSpawnEvent', { world: world, pos: pos, state: state, size: size });
      } catch (error) {
        failure('PortalSpawnEvent', error);
        return false;
      }
    };
    /* ForgeEventFactory.canCreateFluidSource (hasResult). */
    C.createFluidSource = function (world, pos, def) {
      try {
        var state = nmw_World_getBlockState(world, pos);
        if ($rt_suspending()) return !!def;
        var event = runtime.makeEvent(BLOCK + 'CreateFluidSourceEvent', { world: world, pos: pos, state: state });
        return verdict(event, runtime.bus.postFromClient(event), def);
      } catch (error) {
        failure('CreateFluidSourceEvent', error);
        return !!def;
      }
    };
    /* ForgeEventFactory.fireFluidPlaceBlockEvent: not cancelable in Forge —
     * the factory returns whatever newState the event carries. */
    C.fluidPlaceState = function (world, liquidPos, pos, defaultState) {
      try {
        var original = nmw_World_getBlockState(world, pos);
        if ($rt_suspending()) return defaultState;
        var event = runtime.makeEvent(BLOCK + 'FluidPlaceBlockEvent', {
          world: world, pos: pos, liquidPos: liquidPos, state: defaultState,
          newState: defaultState, original: original
        });
        runtime.bus.postFromClient(event);
        return event.getNewState ? (event.getNewState() || defaultState) : defaultState;
      } catch (error) {
        failure('FluidPlaceBlockEvent', error);
        return defaultState;
      }
    };
    /* Forge's Block.canSustainPlant default: mod blocks may attach their own
     * $canSustainPlant, vanilla plants answer through canSustainBush exactly
     * as Forge's BlockBush branch does, and anything carrying a plant type
     * gets Forge's switch. */
    C.canSustainPlant = function (soilState, world, pos, direction, plantable) {
      try {
        var soil = soilState.$block;
        if (typeof soil.$canSustainPlant === 'function') return !!soil.$canSustainPlant(soilState, world, pos, direction, plantable);
        if (plantable instanceof nmb_BlockBush) return !!plantable.$canSustainBush(soilState);
        if (typeof plantable.$getPlantType === 'function') {
          var plantPos = nmum_BlockPos_offset(pos, direction);
          var type = plantable.$getPlantType(world, plantPos);
          if ($rt_suspending()) return undefined;
          var name = type && (type.$enumName || type);
          if (name === 'Crop') return soil === nmi_Blocks_FARMLAND;
          if (name === 'Plains') return soil === nmi_Blocks_GRASS || soil === nmi_Blocks_DIRT || soil === nmi_Blocks_FARMLAND;
          if (name === 'Nether') return soil === nmi_Blocks_SOUL_SAND;
          if (name === 'Desert') return soil === nmi_Blocks_SAND;
          return false;
        }
        return false;
      } catch (error) {
        failure('canSustainPlant', error);
        return undefined;
      }
    };
    /* Forge's Block.isFertile(World, BlockPos): farmland answers from its
     * moisture, mod blocks may attach $isFertile, everything else is not
     * fertile. undefined tells the call site to run the vanilla read. */
    C.soilFertile = function (block, world, pos) {
      try {
        if (typeof block.$isFertile === 'function') return !!block.$isFertile(world, pos);
        if (block === nmi_Blocks_FARMLAND) {
          nmb_BlockFarmland_$callClinit();
          if ($rt_suspending()) return undefined;
          var state = nmw_World_getBlockState(world, pos);
          if ($rt_suspending()) return undefined;
          var moisture = nmbs_BlockStateContainer$StateImplementation_getValue(state, nmb_BlockFarmland_MOISTURE);
          if ($rt_suspending()) return undefined;
          return !!(moisture && moisture.$value > 0);
        }
        return false;
      } catch (error) {
        failure('isFertile', error);
        return undefined;
      }
    };
    /* Forge's Block.isAir: mod blocks may answer; undefined hands the call
     * site back its own vanilla material read. */
    C.isAir = function (state, world, pos) {
      try {
        var airBlock = state.$block;
        if (airBlock && typeof airBlock.$isAir === 'function') return !!airBlock.$isAir(state, world, pos);
      } catch (error) {
        failure('isAir', error);
      }
      return undefined;
    };
    /* Leaves: Forge's default answers with the vanilla constants, and mods
     * may attach $canSustainLeaves / $isLeaves / $beginLeavesDecay. */
    C.canSustainLeaves = function (state, world, pos) {
      try {
        var block = state.$block;
        if (typeof block.$canSustainLeaves === 'function') return !!block.$canSustainLeaves(state, world, pos);
        return block === nmi_Blocks_LOG || block === nmi_Blocks_LOG2;
      } catch (error) {
        failure('canSustainLeaves', error);
        return undefined;
      }
    };
    C.isLeaves = function (state, world, pos) {
      try {
        var block = state.$block;
        if (typeof block.$isLeaves === 'function') return !!block.$isLeaves(state, world, pos);
        nmbm_Material_$callClinit();
        if ($rt_suspending()) return undefined;
        return block.$blockMaterial === nmbm_Material_LEAVES;
      } catch (error) {
        failure('isLeaves', error);
        return undefined;
      }
    };
    /* Forge's canBeReplacedByLeaves default chains isAir || isLeaves; with no
     * hooks the caller's vanilla material check (AIR || LEAVES) answers the
     * same thing, so an absent isAir hook returns undefined and lets it. */
    C.canBeReplacedByLeaves = function (state, world, pos) {
      try {
        var block = state.$block;
        if (typeof block.$canBeReplacedByLeaves === 'function') return !!block.$canBeReplacedByLeaves(state, world, pos);
        var air = C.isAir(state, world, pos);
        if (air === undefined) {
          nmbm_Material_$callClinit();
          if ($rt_suspending()) return undefined;
          air = block.$blockMaterial === nmbm_Material_AIR;
        }
        return air || !!C.isLeaves(state, world, pos);
      } catch (error) {
        failure('canBeReplacedByLeaves', error);
        return undefined;
      }
    };
    /* Forge's AbstractTree.isReplaceable = isAir || isLeaves || isWood ||
     * canGrowInto. The first three terms answer from hooks (Block defaults:
     * isAir/isLeaves fall through to material, isWood to false); a null
     * verdict means no Forge delta and the caller's vanilla canGrowInto run
     * decides, exactly as the fourth OR term would. */
    C.isReplaceable = function (state, world, pos) {
      try {
        var block = state.$block;
        var air = C.isAir(state, world, pos);
        if (air === undefined) {
          nmbm_Material_$callClinit();
          if ($rt_suspending()) return undefined;
          air = block.$blockMaterial === nmbm_Material_AIR;
        }
        if (air) return true;
        if (C.isLeaves(state, world, pos)) return true;
        if (typeof block.$isWood === 'function' && block.$isWood(world, pos)) return true;
        return undefined;
      } catch (error) {
        failure('isReplaceable', error);
        return undefined;
      }
    };
    C.beginLeavesDecay = function (state, world, pos) {
      try {
        var block = state.$block;
        if (typeof block.$beginLeavesDecay === 'function') {
          block.$beginLeavesDecay(state, world, pos);
          return;
        }
        nmb_BlockLeaves_$callClinit();
        if ($rt_suspending()) return;
        var flag = nmbs_BlockStateContainer$StateImplementation_getValue(state, nmb_BlockLeaves_CHECK_DECAY);
        if ($rt_suspending()) return;
        if (flag && flag.$value1) return;
        var next = nmbs_BlockStateContainer$StateImplementation_withProperty(state, nmb_BlockLeaves_CHECK_DECAY, jl_Boolean_valueOf(1));
        if ($rt_suspending()) return;
        var placed = world.$setBlockState(pos, next, 4);
        if ($rt_suspending()) return;
      } catch (error) {
        failure('beginLeavesDecay', error);
      }
    };
    /* Forge's Block.isSideSolid default (Block.patch): the vanilla short
     * circuit, the special-cased blocks, and the normal-cube fallback. Mods
     * may attach $isSideSolid. undefined means "no answer", so the caller
     * keeps its vanilla isFullyOpaque check. Horizontal sides fall back to
     * the normal-cube answer; every site the client splices in asks UP. */
    C.isSideSolid = function (state, world, pos, side) {
      try {
        if (state == null) return false;
        var block = state.$block;
        if (typeof block.$isSideSolid === 'function') return !!block.$isSideSolid(state, world, pos, side);
        nmu_EnumFacing_$callClinit();
        if ($rt_suspending()) return undefined;
        if (side == null) side = nmu_EnumFacing_UP;
        var top = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque(state);
        if ($rt_suspending()) return undefined;
        if (top && side === nmu_EnumFacing_UP) return true;
        if (block instanceof nmb_BlockSlab) {
          nmb_BlockSlab_$callClinit();
          if ($rt_suspending()) return undefined;
          var full = nmbs_BlockStateContainer$StateImplementation_isFullBlock(state);
          if ($rt_suspending()) return undefined;
          var half = nmbs_BlockStateContainer$StateImplementation_getValue(state, nmb_BlockSlab_HALF);
          if ($rt_suspending()) return undefined;
          return !!full || (half === nmb_BlockSlab$EnumBlockHalf_TOP && side === nmu_EnumFacing_UP) || (half === nmb_BlockSlab$EnumBlockHalf_BOTTOM && side === nmu_EnumFacing_DOWN);
        }
        if (block instanceof nmb_BlockFarmland) return side !== nmu_EnumFacing_DOWN && side !== nmu_EnumFacing_UP;
        if (block instanceof nmb_BlockStairs) {
          nmb_BlockStairs_$callClinit();
          if ($rt_suspending()) return undefined;
          var stairHalf = nmbs_BlockStateContainer$StateImplementation_getValue(state, nmb_BlockStairs_HALF);
          if ($rt_suspending()) return undefined;
          var flipped = stairHalf === nmb_BlockStairs$EnumHalf_TOP;
          if (side === nmu_EnumFacing_UP) return flipped;
          if (side === nmu_EnumFacing_DOWN) return !flipped;
          return !!block.$isNormalCube(state);
        }
        if (block instanceof nmb_BlockSnow) {
          nmb_BlockSnow_$callClinit();
          if ($rt_suspending()) return undefined;
          var layers = nmbs_BlockStateContainer$StateImplementation_getValue(state, nmb_BlockSnow_LAYERS);
          if ($rt_suspending()) return undefined;
          return layers.$value >= 8;
        }
        if (block instanceof nmb_BlockHopper && side === nmu_EnumFacing_UP) return true;
        if (block instanceof nmb_BlockCompressedPowered) return true;
        return !!block.$isNormalCube(state);
      } catch (error) {
        failure('isSideSolid', error);
        return undefined;
      }
    };
    /* Forge's NoteBlockEvent.Play from BlockNote.eventReceived: post it,
     * honor cancel, and hand back [instrument ordinal, noteId] as the event
     * left them. null means canceled; undefined means no bridge, so the
     * caller keeps the vanilla ids. */
    C.noteBlockPlay = function (world, pos, state, id, param) {
      try {
        var NOTE = 'net.minecraftforge.event.world.NoteBlockEvent$';
        var names = ['F_SHARP', 'G', 'G_SHARP', 'A', 'A_SHARP', 'B', 'C', 'C_SHARP', 'D', 'D_SHARP', 'E', 'F'];
        var event = runtime.makeEvent(NOTE + 'Play', {
          world: world, pos: pos, state: state, noteId: param,
          instrument: runtime.getStatic(NOTE + 'Instrument', names[id] || 'F_SHARP', null)
        });
        if (runtime.bus.postFromClient(event)) return null;
        var inst = event.getInstrument ? event.getInstrument() : null;
        return [inst != null && inst.$ordinal != null ? inst.$ordinal : id,
          event.getVanillaNoteId ? event.getVanillaNoteId() : param];
      } catch (error) {
        failure('NoteBlockEvent.Play', error);
        return [id, param];
      }
    };
    return {
      harvest: 'HarvestDropsEvent', trample: 'FarmlandTrampleEvent',
      cropPre: 'CropGrowEvent.Pre', cropPost: 'CropGrowEvent.Post',
      portal: 'PortalSpawnEvent', fluidSource: 'CreateFluidSourceEvent',
      fluidPlace: 'FluidPlaceBlockEvent'
    };
  };

  C.installForgeGuiEvents = function (runtime) {
    var prefix = 'net.minecraftforge.client.event.GuiScreenEvent$';
    var wrapped = new WeakSet();
    var pointer = new WeakMap();
    var failures = new Map();
    function post(type, fields, event) {
      var screenType = fields.gui && fields.gui.constructor;
      var failedTypes = failures.get(type);
      if (failedTypes && failedTypes.has(screenType)) return false;
      var previous = runtime.bus.lastFailure;
      var result = runtime.bus.postFromClient(event || runtime.makeEvent(prefix + type, fields));
      var failure = runtime.bus.lastFailure;
      if (failure && failure !== previous) {
        if (!failedTypes) failures.set(type, failedTypes = new Set());
        failedTypes.add(screenType);
        var report = window.__forgejsRun;
        if (report) {
          report.guiEventErrors = report.guiEventErrors || {};
          report.guiEventErrors[type] = String(failure.error && failure.error.message || failure.error);
        }
      }
      return result;
    }
    C.cancelGuiInit = function (screen) {
      return post('InitGuiEvent$Pre', { gui: screen, buttons: screen.$buttonList });
    };
    function action(phase, screen, button) {
      var type = 'ActionPerformedEvent$' + phase;
      var fields = { gui: screen, button: button };
      var event = runtime.makeEvent(prefix + type, Object.assign(fields, {
        buttons: ju_ArrayList__init_4(screen.$buttonList)
      }));
      return { canceled: post(type, fields, event), button: event.getButton() };
    }
    C.beforeGuiAction = function (screen, button) {
      var result = action('Pre', screen, button);
      return result.canceled ? undefined : result.button;
    };
    C.afterGuiAction = function (screen, button) {
      if (screen.$mc1?.$currentScreen === screen) action('Post', screen, button);
    };
    /* ClientChatEvent: canceled -> '' drops the message, otherwise the
     * (possibly rewritten) message replaces the outgoing text. */
    C.onClientSendMessage = function (message) {
      try {
        var event = runtime.makeEvent('net.minecraftforge.event.entity.player.ClientChatEvent', { message: message });
        if (runtime.bus.postFromClient(event)) return '';
        var out = typeof event.getMessage === 'function' ? event.getMessage() : event.$message;
        return typeof out === 'string' ? out : message;
      } catch (error) {
        var report = window.__forgejsRun;
        if (report) {
          report.guiEventErrors = report.guiEventErrors || {};
          report.guiEventErrors.ClientChatEvent = String((error && error.message) || error);
        }
        return undefined;
      }
    };
    /* ItemTooltipEvent — Forge fires it while ItemStack.getTooltip builds the
     * lines; this port posts it at the draw seam with the same stack and lines,
     * so a LOW-priority listener edits what is about to be drawn. The flag is the
     * client's own enum: isAdvanced is the instance method behind the SRG name a
     * jar calls, so the constants have to be real enum objects. */
    C.postItemTooltip = function (stack, lines, screen) {
      if (!stack || !lines) return false;
      var mc = screen && screen.$mc1;
      var player = mc && mc.$player;
      if (!player) return false;
      var advanced = false;
      try {
        if (typeof nmcu_ITooltipFlag$TooltipFlags_$callClinit === 'function') nmcu_ITooltipFlag$TooltipFlags_$callClinit();
        advanced = !!(mc.$gameSettings && mc.$gameSettings.$advancedItemTooltips);
      } catch (e) { return false; }
      var flags = advanced ? nmcu_ITooltipFlag$TooltipFlags_ADVANCED : nmcu_ITooltipFlag$TooltipFlags_NORMAL;
      if (!flags) return false;
      var fields = { itemStack: stack, entity: player, toolTip: lines, flags: flags };
      var event = runtime.makeEvent('net.minecraftforge.event.entity.player.ItemTooltipEvent', fields);
      return post('ItemTooltipEvent', fields, event);
    };
    C.beforeGuiShow = function (game, screen) {
      var event;
      try {
        event = runtime.makeEvent('net.minecraftforge.client.event.GuiOpenEvent', { gui: screen });
        if (runtime.bus.postFromClient(event)) return undefined;
        return event.getGui();
      } catch (error) {
        var report = window.__forgejsRun;
        if (report) {
          report.guiEventErrors = report.guiEventErrors || {};
          report.guiEventErrors.GuiOpenEvent = String(error && error.message || error);
        }
        return screen;
      }
    };
    function input(original, type, screenOf, handledKey) {
      var native = lifecycle(original, null, function (_, args) {
        var screen = screenOf(args);
        /* Forge: a listener may set keyHandled/mouseHandled during the
         * input pass to suppress this Post (the fields are Forge-added, so
         * undefined keeps vanilla behavior). */
        if (handledKey && screen[handledKey]) return;
        if (screen.$mc1 && screen.$mc1.$currentScreen === screen) post(type + '$Post', { gui: screen });
      });
      return function () {
        var screen = screenOf(arguments);
        if (!$rt_resuming()) {
          if (handledKey) screen[handledKey] = false;
          if (post(type + '$Pre', { gui: screen })) return;
        }
        return native.apply(this, arguments);
      };
    }
    var keyboard = C.wrap('nmcg_GuiScreen_handleKeyboardInput', function (original) {
      return input(original, 'KeyboardInputEvent', function (args) { return args[0]; }, 'keyHandled');
    });
    var init = C.wrap('nmcg_GuiScreen_setWorldAndResolution', function (original) {
      return lifecycle(original, function (screen) {
        if (!wrapped.has(screen) && typeof screen.$drawScreen === 'function') {
          var nativeDraw = screen.$drawScreen;
          var draw = lifecycle(function (x, y, ticks, canceled) {
            if (!canceled) return nativeDraw.call(screen, x, y, ticks);
          }, null, function (_, args) {
            if (!args[3]) post('DrawScreenEvent$Post', { gui: screen, x: args[0], y: args[1], ticks: args[2] });
          });
          var canceled = false;
          screen.$drawScreen = function (x, y, ticks) {
            if (!$rt_resuming()) {
              pointer.set(screen, { x: x, y: y });
              canceled = post('DrawScreenEvent$Pre', { gui: screen, x: x, y: y, ticks: ticks });
            }
            return draw(x, y, ticks, canceled);
          };
          if (typeof screen.$handleMouseInput === 'function') {
            screen.$handleMouseInput = input(screen.$handleMouseInput, 'MouseInputEvent', function () { return screen; }, 'mouseHandled');
          }
          wrapped.add(screen);
        }
      }, function (_, args) {
        var screen = args[0];
        post('InitGuiEvent$Post', { gui: screen, buttons: screen.$buttonList });
      });
    });
    if (init === 'wrapped') {
      bindVirtual(C.lookup('nmcg_GuiScreen'), '$setWorldAndResolution',
        C.lookup('nmcg_GuiScreen_setWorldAndResolution'));
    }
    var background = C.wrap('nmcg_GuiScreen_drawDefaultBackground', function (original) {
      return lifecycle(original, null, function (_, args) {
        var mouse = pointer.get(args[0]);
        if (mouse) post('BackgroundDrawnEvent', { gui: args[0], x: mouse.x, y: mouse.y });
      });
    });
    return { init: init, background: background, keyboard: keyboard };
  };

  C.installForgeLifecycle = function (runtime, onTick) {
    C.clientLifecycleRuntime = runtime;
    function worldEvent(phase, value) {
      if (!value) return;
      try { runtime.nativeWorld(phase, value); }
      catch (error) { fail('client world ' + phase, error); }
    }
    /* batch11: the client-loop events Forge posts from Minecraft's own
     * methods. ClientTick and WorldEvent.Unload already ride the wraps
     * below; these cover the render tick, the raw-input loops and the
     * empty-hand clicks. Fields are seeded explicitly because makeEvent
     * never runs a gameplay constructor - a throw is recorded by fail()
     * and the caller falls back to vanilla. */
    C.fireRenderTick = function (phase, partialTicks) {
      try {
        var TICK = 'net.minecraftforge.fml.common.gameevent.TickEvent$';
        return runtime.bus.postFromClient(runtime.makeEvent(TICK + 'RenderTickEvent', {
          type: runtime.ENUMS[TICK + 'Type'].RENDER,
          side: runtime.SIDE.CLIENT,
          phase: runtime.ENUMS[TICK + 'Phase'][phase],
          renderTickTime: partialTicks
        }));
      } catch (error) {
        fail('render tick ' + phase, error);
        return false;
      }
    };
    C.fireKeyInput = function () {
      try {
        return runtime.bus.postFromClient(runtime.makeEvent(
          'net.minecraftforge.fml.common.gameevent.InputEvent$KeyInputEvent', {}));
      } catch (error) {
        fail('key input', error);
        return false;
      }
    };
    C.fireMouseInput = function () {
      try {
        return runtime.bus.postFromClient(runtime.makeEvent(
          'net.minecraftforge.fml.common.gameevent.InputEvent$MouseInputEvent', {}));
      } catch (error) {
        fail('mouse input', error);
        return false;
      }
    };
    /* The MouseEvent class fills X/Y/Button from the live LWJGL event, but
     * makeEvent skips that constructor - seed the fields here from the same
     * getters while the event is still current. */
    C.fireMouseEvent = function () {
      try {
        return runtime.bus.postFromClient(runtime.makeEvent('net.minecraftforge.client.event.MouseEvent', {
          X: 0, Y: 0, DX: 0, DY: 0,
          DWheel: nle_Mouse_getEventDWheel(),
          Button: nle_Mouse_getEventButton(),
          ButtonState: nle_Mouse_getEventButtonState(),
          Nanoseconds: 0
        }));
      } catch (error) {
        fail('mouse event', error);
        return false;
      }
    };
    C.onEmptyClick = function (player, hand) {
      try {
        var pos = player ? nmum_BlockPos__init_0(player.$posX, player.$posY, player.$posZ) : null;
        return runtime.bus.postFromClient(runtime.makeEvent(
          'net.minecraftforge.event.entity.player.PlayerInteractEvent$RightClickEmpty', {
            entity: player, player: player, hand: hand, pos: pos, face: null,
            cancellation: typeof nmu_EnumActionResult_PASS !== 'undefined' ? nmu_EnumActionResult_PASS : null
          }));
      } catch (error) {
        fail('right click empty', error);
        return false;
      }
    };
    C.onEmptyLeftClick = function (player) {
      try {
        var pos = player ? nmum_BlockPos__init_0(player.$posX, player.$posY, player.$posZ) : null;
        return runtime.bus.postFromClient(runtime.makeEvent(
          'net.minecraftforge.event.entity.player.PlayerInteractEvent$LeftClickEmpty', {
            entity: player, player: player,
            hand: typeof nmu_EnumHand_MAIN_HAND !== 'undefined' ? nmu_EnumHand_MAIN_HAND : null,
            pos: pos, face: null,
            cancellation: typeof nmu_EnumActionResult_PASS !== 'undefined' ? nmu_EnumActionResult_PASS : null
          }));
      } catch (error) {
        fail('left click empty', error);
        return false;
      }
    };
    var worldLoadSymbol = C.lookup('nmc_Minecraft_loadWorld0') ? 'nmc_Minecraft_loadWorld0' : 'nmc_Minecraft_loadWorld';
    C.wrap(worldLoadSymbol, function (original) {
      return lifecycle(original, function (game, next) {
        var prev = game.$world !== undefined ? game.$world : game.$theWorld;
        if (prev !== next) {
          C.flushForgeClientChunks?.(prev);
          worldEvent('Unload', prev);
        }
        return prev;
      }, function (prev, args) {
        var current = args[0].$world !== undefined ? args[0].$world : args[0].$theWorld;
        if (current !== prev) worldEvent('Load', current);
      });
    });
    return C.wrap('nmc_Minecraft_runTick', function (original) {
      return lifecycle(original, function () { onTick('START'); }, function () { onTick('END'); });
    }) === 'wrapped';
  };

  C.installForgeModels = function (runtime) {
    var pendingModels = new WeakMap();
    var adaptedModels = new WeakMap();
    C.wrap('nmcrt_TextureMap_loadTextureAtlas', function (original) {
      return lifecycle(original, function (atlas) {
        var game = mc();
        if (!game || atlas !== game.$textureMapBlocks) return;
        try {
          pendingModels.set(atlas, runtime.nativePrepareItemModels(function (name) {
            nmcrt_TextureMap_registerSprite(atlas, nmu_ResourceLocation__init_3($rt_str(name)));
          }));
        } catch (error) { fail('custom model textures', error); }
      });
    });
    var modelReload = C.wrap('nmcrbm_ModelManager_onResourceManagerReload', function (original) {
      return lifecycle(original, function (modelManager, manager) {
        try {
          if (modelManager.$texMap) pendingModels.delete(modelManager.$texMap);
          runtime.nativeModelReload(manager);
        } catch (error) { fail('model reload', error); }
      }, function (_, args) {
        var atlas = args[0].$texMap;
        if (!atlas || !pendingModels.has(atlas)) return;
        var plan = pendingModels.get(atlas);
        pendingModels.delete(atlas);
        try {
          runtime.nativeBakeItemModels(plan, nmcrv_DefaultVertexFormats_ITEM, function (name) {
            return nmcrt_TextureMap_getAtlasSprite(atlas, $rt_str(name));
          }, nmcrv_DefaultVertexFormats_BLOCK);
          adaptedModels = new WeakMap();
        } catch (error) { fail('custom model bake', error); }
      });
    });
    if (modelReload === 'wrapped') {
      bindVirtual(nmcrbm_ModelManager, '$onResourceManagerReload', nmcrbm_ModelManager_onResourceManagerReload);
    }
    function adaptModel(model, fallback) {
      if (typeof model.$getQuads === 'function') return model;
      if (adaptedModels.has(model)) return adaptedModels.get(model);
      function forward(name, descriptor, nativeName) {
        return function () {
          try {
            var result = runtime.nativeModelCall(model, name, descriptor, Array.prototype.slice.call(arguments));
            return result;
          } catch (error) {
            fail('baked model ' + name, error);
            return fallback[nativeName].apply(fallback, arguments);
          }
        };
      }
      var adapter = {
        $forgejsBakedModel: model,
        $getQuads: function (state, side, seed) {
          try {
            if (model.$jar && seed && typeof seed === 'object' && Number.isInteger(seed.lo) && Number.isInteger(seed.hi)) {
              var javaSeed = (BigInt(seed.hi) << 32n) | BigInt(seed.lo >>> 0);
            }
            var value = runtime.nativeModelCall(model, 'func_188616_a', '(Lnet/minecraft/block/state/IBlockState;Lnet/minecraft/util/EnumFacing;J)Ljava/util/List;', [state, side, javaSeed === undefined ? seed : javaSeed]);
            if (value && typeof value.$iterator === 'function') return value;
            var list = ju_ArrayList__init_();
            for (var quad of runtime.collectionItems(value)) {
              if (!(quad instanceof nmcrbm_BakedQuad)) throw new Error('Model returned a non-native quad');
              ju_ArrayList_add(list, quad);
            }
            return list;
          } catch (error) { fail('baked model quads', error); return fallback.$getQuads(state, side, seed); }
        },
        $isAmbientOcclusion: forward('func_177555_b', '()Z', '$isAmbientOcclusion'),
        $isGui3d: forward('func_177556_c', '()Z', '$isGui3d'),
        $isBuiltInRenderer: forward('func_188618_c', '()Z', '$isBuiltInRenderer'),
        $getParticleTexture: forward('func_177554_e', '()Lnet/minecraft/client/renderer/texture/TextureAtlasSprite;', '$getParticleTexture'),
        $getItemCameraTransforms: forward('func_177552_f', '()Lnet/minecraft/client/renderer/block/model/ItemCameraTransforms;', '$getItemCameraTransforms'),
        $getOverrides: forward('func_188617_f', '()Lnet/minecraft/client/renderer/block/model/ItemOverrideList;', '$getOverrides')
      };
      adaptedModels.set(model, adapter);
      return adapter;
    }
    C.wrap('nmcr_BlockModelShapes_getModelForState', function (original) {
      return function (shapes, state) {
        var baked = runtime.nativeBlockModel(state);
        var vanilla = original.apply(this, arguments);
        return baked && vanilla ? adaptModel(baked, vanilla) : vanilla;
      };
    });
    function perspective(baked, type) {
      if (!baked || !baked.$forgejsBakedModel || !type) return baked;
      try {
        var result = runtime.nativePerspective(baked.$forgejsBakedModel, type);
        if (!result || !nmcrbm_ItemTransformVec3f_DEFAULT) return baked;
        var selected = adaptModel(result.model, baked);
        var transform = nmcrbm_ItemTransformVec3f_DEFAULT;
        if (result.matrix) {
          var matrix = new nlev_Matrix4f();
          for (var row = 0; row < 4; row++) for (var col = 0; col < 4; col++) {
            var name = 'm' + row + col;
            var value = result.matrix[name] ?? result.matrix['$' + name];
            if (!Number.isFinite(value)) throw new Error('Invalid perspective matrix: ' + name);
            matrix['$' + name] = value;
          }
          transform = Object.create(transform);
          transform.$forgejsPerspectiveMatrix = matrix;
          if (nlev_Matrix4f_determinant(matrix) < 0) {
            transform.$scale3 = Object.create(transform.$scale3);
            transform.$scale3.$x1 = -1;
          }
        }
        var camera = { $forgejsPerspective: transform };
        var scoped = Object.create(selected);
        scoped.$getItemCameraTransforms = function () { return camera; };
        return scoped;
      } catch (error) { fail('model perspective', error); return baked; }
    }
    C.wrap('nmcrbm_ItemCameraTransforms_getTransform', function (original) {
      return function (camera) {
        return camera && camera.$forgejsPerspective || original.apply(this, arguments);
      };
    });
    C.wrap('nmcrbm_ItemCameraTransforms_applyTransformSide', function (original) {
      return function (transform) {
        if (transform && transform.$forgejsPerspectiveMatrix) return nleo_GlStateManager_multMatrix(transform.$forgejsPerspectiveMatrix);
        return original.apply(this, arguments);
      };
    });
    C.wrap('nmcr_RenderItem_renderItemModel', function (original) {
      return function (renderer, stack, model, type) {
        if (!$rt_resuming()) arguments[2] = perspective(model, type);
        return original.apply(this, arguments);
      };
    });
    C.wrap('nmcr_RenderItem_func_191962_a', function (original) {
      return function (renderer, stack, x, y, model) {
        if (!$rt_resuming()) arguments[4] = perspective(model, nmcrbm_ItemCameraTransforms$TransformType_GUI);
        return original.apply(this, arguments);
      };
    });
    C.wrap('nmcr_ItemModelMesher_getItemModel', function (original) {
      return function (mesher, stack) {
        if (!$rt_resuming() && stack && stack.$item0) {
          var item = stack.$item0;
          var model = runtime.nativeItemModel(item, item.$maxDamage > 0 ? 0 : stack.$itemDamage);
          var manager = mesher.$modelManager2 || mesher.$modelManager;
          var fallback = manager && manager.$defaultModel;
          if (model && fallback) return adaptModel(model, fallback);
        }
        return original.apply(this, arguments);
      };
    });
  };

  // A Forge TextureMap subclass may register as tickable before its atlas has
  // been uploaded. This client's optimized tick assumes native stitch created
  // the framebuffer arrays. Leave stock atlases and ready mod atlases alone.
  if (typeof nmcrt_TextureMap_tick === 'function') {
    C.wrap('nmcrt_TextureMap_tick', function (original) {
      return function (atlas) {
        if (!$rt_resuming() && atlas && atlas.$jar && atlas.$copyColorFramebuffer == null) return;
        return original.apply(this, arguments);
      };
    });
    bindVirtual(nmcrt_TextureMap, '$tick', nmcrt_TextureMap_tick);
  }

  C.fireTextureStitch = function (phase, atlas) {
    if (typeof C.onTextureStitch === 'function') C.onTextureStitch(phase, atlas);
  };
  // In this build loadSprites clears and populates the map internally. The
  // atlas entry is the first stable seam after that clear and before stitching.
  C.wrap('nmcrt_TextureMap_loadTextureAtlas', function (original) {
    return lifecycle(original, function (atlas) {
      C.fireTextureStitch('Pre', atlas);
      return atlas;
    }, function (atlas) {
      C.fireTextureStitch('Post', atlas);
    });
  });

  /* The startup gate below is opt-in, but the load order it protects is not: a
   * mod's constructor or preInit calls
   * Minecraft.getTextureManager().loadTickableTexture(...), and that object
   * exists only once startGame has run. Track the boot without freezing
   * anything, so the loader can wait for the object — or know that this
   * sandbox never starts the game at all. */
  if (window.__forgejsNativeStartupGate !== true &&
      typeof C.lookup('nmc_Minecraft_startGame') === 'function') {
    var clientBoot = C.clientBoot = { entered: false, finished: false };
    C.wrap('nmc_Minecraft_startGame', function (original) {
      return function (game) {
        clientBoot.entered = true;
        try {
          var result = original(game);
          if (!$rt_suspending()) clientBoot.finished = true;
          return result;
        } catch (error) {
          clientBoot.finished = true;
          throw error;
        }
      };
    });
  }

  /* This build keeps the frame's partial tick as a local in runTick and hands
   * it to the renderer, so Minecraft.getRenderPartialTicks() — which mods call
   * (JEI's debug recipe animates with it) — has no field to read. Capture it
   * where it flows. */
  if (typeof C.lookup('nmcr_EntityRenderer_updateCameraAndRender') === 'function') {
    C.partialTicks = 0;
    C.wrap('nmcr_EntityRenderer_updateCameraAndRender', function (original) {
      /* the fork renders with a nanoTime argument beside the partial tick and
       * subtracts Longs with it — forward every argument, or the frame's timing
       * math receives undefined and dies mixing BigInt with other types */
      return function () {
        C.partialTicks = arguments[1];
        return original.apply(null, arguments);
      };
    });
  }

  /* ===== Godrays =====
   * The sun's screen position comes from the world's celestial angle and the
   * camera's yaw/pitch; the frame is read back — only while the sun is up and
   * actually in front of the camera, so the cost lands exactly where the effect
   * does — uploaded as a texture, and a stack of radial taps is drawn additively
   * toward it. The taps sample the scene itself, so mountains, trees and your
   * own hand cut the light the same way they already cut the sky: bright sky
   * flows around whatever stands between you and the sun. */
  var godrays = (function () {
    var STORE = 'godrays';
    var TAPS = 16;
    var DECAY = 0.96;    /* how fast each step away from the fragment weighs less */
    var GAIN = 0.5;      /* overall additive weight — the sky brightens, not blows out */
    var enabled = false;
    var frames = 0;
    var texId = 0, texW = 0, texH = 0, pixels = null, pixelBytes = null;
    /* What the effect did on the last frame, in words: the panel's Tweaks row
     * shows it live, so "nothing is happening" always says why — off, night,
     * behind you, or the error that stopped it. */
    var lastStatus = 'off';

    function poll() {
      try { enabled = window.localStorage.getItem(STORE) === '1'; }
      catch (e) { enabled = false; }
      if (!enabled) lastStatus = 'off';
      else if (lastStatus === 'off') lastStatus = 'waiting for a world';
      return enabled;
    }

    function status() { return lastStatus; }

    /* The frame wrapper calls this instead of letting a draw error vanish:
     * the effect may never break the frame, but it has to be able to say so. */
    function fail(e) {
      lastStatus = 'error: ' + (e && e.message ? e.message : String(e));
    }

    /* Where the sun hangs in the sky: angle 0 is noon straight up, a quarter
     * turn is the western horizon, half is midnight below. Derived from the sky
     * pass — it lays the sun quad flat at +Y, rotates by celestialAngle*360 about
     * X, after a -90 about Y — and cross-checked against the sunrise-color
     * timing, which peaks exactly where this puts the horizon. */
    function sunDirection(angle) {
      var phi = angle * Math.PI * 2;
      return { x: -Math.sin(phi), y: Math.cos(phi), z: 0 };
    }

    /* A world direction to screen pixels (origin top-left); null when the sun is
     * behind the camera or grazing the view plane. Pitch is clamped so the view
     * basis never collapses looking straight up or down. */
    function projectSun(dir, yawDeg, pitchDeg, fovDeg, w, h) {
      var yaw = yawDeg * Math.PI / 180;
      var pitch = Math.max(-89, Math.min(89, pitchDeg)) * Math.PI / 180;
      var cp = Math.cos(pitch);
      /* the look vector: yaw 0 faces +Z, pitch positive looks down */
      var fx = -Math.sin(yaw) * cp, fy = -Math.sin(pitch), fz = Math.cos(yaw) * cp;
      var rl = Math.sqrt(fx * fx + fz * fz);
      if (rl < 1e-6) return null;
      var rx = -fz / rl, rz = fx / rl;                 /* right = look × worldUp */
      var ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy; /* up = right × look */
      var df = dir.x * fx + dir.y * fy + dir.z * fz;
      if (!(df > 0.005)) return null;                 /* behind, or edge-on */
      var dr = dir.x * rx + dir.z * rz;
      var du = dir.x * ux + dir.y * uy + dir.z * uz;
      var fov = fovDeg > 1 && fovDeg < 179 ? fovDeg : 70;
      var tanHalf = Math.tan(fov * Math.PI / 360);
      var ndcX = (dr / df) / (tanHalf * (w / h));
      var ndcY = (du / df) / tanHalf;
      var x = (ndcX * 0.5 + 0.5) * w, y = (0.5 - ndcY * 0.5) * h;
      if (!isFinite(x) || !isFinite(y)) return null;
      return { x: x, y: y };
    }

    /* Read the frame back and stage it as a texture. Runs only behind every
     * guard in draw(), so the stall happens when the sun is in view — and never
     * at all when it is not. */
    function capture(w, h) {
      if (!texId || texW !== w || texH !== h) {
        if (texId) { try { nleo_GlStateManager_deleteTexture(texId); } catch (e) {} }
        texId = nleo_GlStateManager_generateTexture();
        nmcrt_TextureUtil_allocateTexture(texId, w, h);
        nleo_EaglercraftGPU_glTexParameteri(3553, 10242, 33071); /* wrap S: clamp */
        nleo_EaglercraftGPU_glTexParameteri(3553, 10243, 33071); /* wrap T: clamp */
        nleo_EaglercraftGPU_glTexParameteri(3553, 10241, 9729);  /* min: linear */
        nleo_EaglercraftGPU_glTexParameteri(3553, 10240, 9729);  /* mag: linear */
        texW = w; texH = h; pixels = null; pixelBytes = null;
      }
      if (!pixels) {
        /* glReadPixels takes a byte buffer, glTexSubImage2D an int buffer —
         * two views of one allocation, so the frame that was read is exactly
         * the frame that gets staged. */
        pixelBytes = nlei_PlatformRuntime_allocateByteBuffer(w * h * 4);
        pixels = nleib_EaglerArrayIntBuffer__init_(new Int32Array(
            pixelBytes.$typedArray.buffer, pixelBytes.$typedArray.byteOffset, w * h));
      }
      nleo_EaglercraftGPU_glReadPixels(0, 0, w, h, 6408, 521, pixelBytes);
      nleo_GlStateManager_bindTexture(texId);
      nleo_EaglercraftGPU_glTexSubImage2D(3553, 0, 0, 0, w, h, 6408, 521, pixels);
    }

    /* The draw itself: every piece of state it touches is taken from the
     * GlStateManager caches before and put back after, so the hand, the HUD and
     * the next frame never see a trace of it. */
    function renderTaps(screen, w, h, intensity) {
      var prev = {
        blend: nleo_GlStateManager_stateBlend,
        blendSRC: nleo_GlStateManager_stateBlendSRC,
        blendDST: nleo_GlStateManager_stateBlendDST,
        depthTest: nleo_GlStateManager_stateDepthTest,
        depthMask: nleo_GlStateManager_stateDepthMask,
        alpha: nleo_GlStateManager_stateAlphaTest,
        alphaRef: nleo_GlStateManager_stateAlphaTestRef,
        lighting: nleo_GlStateManager_stateLighting,
        fog: nleo_GlStateManager_stateFog,
        cull: nleo_GlStateManager_stateCull,
        texture: nleo_GlStateManager_stateTexture,
        colorR: nleo_GlStateManager_stateColorR,
        colorG: nleo_GlStateManager_stateColorG,
        colorB: nleo_GlStateManager_stateColorB,
        colorA: nleo_GlStateManager_stateColorA,
        textureId: nleo_GlStateManager_boundTexture.data[nleo_GlStateManager_activeTexture]
      };
      var pushed = 0;
      try {
        capture(w, h);
        nleo_GlStateManager_disableAlpha();
        nleo_GlStateManager_disableDepth();
        nleo_GlStateManager_depthMask(false);
        nleo_GlStateManager_disableLighting();
        nleo_GlStateManager_disableFog();
        nleo_GlStateManager_disableCull();
        nleo_GlStateManager_enableTexture2D();
        nleo_GlStateManager_enableBlend();
        nleo_GlStateManager_tryBlendFuncSeparate(1, 1, 1, 1); /* additive */
        /* the taps live in pixel space: an ortho over the display, no matrices
         * of the world's touching the projection */
        nleo_GlStateManager_matrixMode(5889);
        nleo_GlStateManager_pushMatrix();
        nleo_GlStateManager_loadIdentity();
        nleo_GlStateManager_ortho(0, w, h, 0, -1, 1);
        nleo_GlStateManager_matrixMode(5888);
        nleo_GlStateManager_pushMatrix();
        nleo_GlStateManager_loadIdentity();
        pushed = 2;
        nleo_GlStateManager_bindTexture(texId);

        var sunU = screen.x / w, sunV = 1 - screen.y / h;
        var tess = nmcr_Tessellator_getInstance();
        var wr = tess.$worldRenderer;
        nmcrv_DefaultVertexFormats_$callClinit();
        nleo_WorldRenderer_begin(wr, 7, nmcrv_DefaultVertexFormats_POSITION_TEX);
        var sumW = 0, i;
        for (i = 0; i < TAPS; i++) sumW += Math.pow(DECAY, i);
        var corners = [[0, 0], [w, 0], [w, h], [0, h]];
        for (i = 0; i < TAPS; i++) {
          var a = (i + 1) / TAPS;
          var g = Math.pow(DECAY, i) / sumW * intensity;
          nleo_GlStateManager_color(g, g * 0.94, g * 0.82, 1);
          for (var c = 0; c < 4; c++) {
            var px = corners[c][0], py = corners[c][1];
            /* each tap samples along the line from its corner toward the sun */
            wr = nleo_WorldRenderer_pos(wr, px, py, 0);
            wr = nleo_WorldRenderer_tex(wr,
                (1 - a) * (px / w) + a * sunU,
                (1 - a) * (1 - py / h) + a * sunV);
            nleo_WorldRenderer_endVertex(wr);
          }
        }
        nmcr_Tessellator_draw(tess);
      } finally {
        if (pushed === 2) {
          nleo_GlStateManager_matrixMode(5888);
          nleo_GlStateManager_popMatrix();
          nleo_GlStateManager_matrixMode(5889);
          nleo_GlStateManager_popMatrix();
          nleo_GlStateManager_matrixMode(5888);
        }
        nleo_GlStateManager_color(prev.colorR, prev.colorG, prev.colorB, prev.colorA);
        if (prev.texture) nleo_GlStateManager_enableTexture2D();
        else nleo_GlStateManager_disableTexture2D();
        if (prev.blend) {
          nleo_GlStateManager_enableBlend();
          nleo_GlStateManager_tryBlendFuncSeparate(prev.blendSRC & 0xFFFF, prev.blendDST & 0xFFFF,
              (prev.blendSRC >>> 16) & 0xFFFF, (prev.blendDST >>> 16) & 0xFFFF);
        } else {
          nleo_GlStateManager_disableBlend();
        }
        if (prev.cull) nleo_GlStateManager_enableCull(); else nleo_GlStateManager_disableCull();
        if (prev.fog) nleo_GlStateManager_enableFog(); else nleo_GlStateManager_disableFog();
        if (prev.lighting) nleo_GlStateManager_enableLighting(); else nleo_GlStateManager_disableLighting();
        nleo_GlStateManager_depthMask(prev.depthMask == null ? true : !!prev.depthMask);
        if (prev.depthTest) nleo_GlStateManager_enableDepth(); else nleo_GlStateManager_disableDepth();
        if (prev.alpha) nleo_GlStateManager_enableAlpha(); else nleo_GlStateManager_disableAlpha();
        nleo_GlStateManager_alphaFunc(516, prev.alphaRef != null ? prev.alphaRef : 0.1);
        if (prev.textureId) nleo_GlStateManager_bindTexture(prev.textureId);
      }
    }

    /* Every guard, cheapest first: nothing below costs a frame read-back until
     * the sun is up, in front of the camera, and the world is the surface world.
     * Each exit leaves a sentence behind for status(). */
    function draw(renderer, partialTicks) {
      if (!enabled) { lastStatus = 'off'; return false; }
      if (!renderer) { lastStatus = 'waiting for a world'; return false; }
      var mc = renderer.$mc0;
      var world = mc && mc.$world;
      if (!world || !mc.$renderViewEntity || !mc.$gameSettings || !mc.$displayWidth) {
        lastStatus = 'waiting for a world';
        return false;
      }
      if (mc.$gameSettings.$thirdPersonView !== 0) { lastStatus = 'first person only'; return false; }
      if (mc.$gameSettings.$anaglyph) { lastStatus = 'anaglyph3D is on'; return false; }
      var provider = world.$provider;
      if (!provider || !provider.$isSurfaceWorld()) { lastStatus = 'not in this dimension'; return false; }
      var sun = sunDirection(nmw_World_getCelestialAngle(world, partialTicks));
      if (!(sun.y > 0.002)) { lastStatus = 'the sun is below the horizon'; return false; }
      var w = mc.$displayWidth, h = mc.$displayHeight;
      if (!w || !h) { lastStatus = 'waiting for a frame'; return false; }
      var view = mc.$renderViewEntity;
      var screen = projectSun(sun, view.$rotationYaw, view.$rotationPitch,
          nmcr_EntityRenderer_getFOVModifier(renderer, partialTicks, true), w, h);
      if (!screen) { lastStatus = 'the sun is behind you'; return false; }
      var intensity = GAIN * Math.min(1, sun.y / 0.15); /* fade the first ~9° above the horizon */
      intensity *= 1 - nmw_World_getRainStrength(world, partialTicks) * 0.85;
      if (intensity <= 0.01) { lastStatus = 'too faint — low sun or heavy rain'; return false; }
      renderTaps(screen, w, h, intensity);
      lastStatus = 'drawing';
      return true;
    }

    function tick() {
      if ((frames++ % 30) === 0) poll(); /* a toggle in the launcher lands mid-game too */
    }

    poll();
    return { sunDirection: sunDirection, projectSun: projectSun, poll: poll, tick: tick,
             draw: draw, status: status, fail: fail,
             isEnabled: function () { return enabled; } };
  })();

  C.godrays = godrays;

  if (typeof C.lookup('nmcr_EntityRenderer_renderWorld') === 'function') {
    C.wrap('nmcr_EntityRenderer_renderWorld', function (original) {
      return function () {
        var out = original.apply(null, arguments);
        /* a suspended frame is only half rendered — wait for the resume that
         * finishes it, or the taps would sample a frame still being drawn */
        var busy = false;
        try { busy = typeof $rt_suspending === 'function' && $rt_suspending(); } catch (e) { busy = true; }
        if (!busy) {
          godrays.tick();
          try { godrays.draw(arguments[0], arguments[1]); }
          catch (e) { godrays.fail(e); } /* never break the frame — but say why it stopped */
        }
        return out;
      };
    });
  }

  // Opt-in while validating the native startup continuation with original JARs.
  if (window.__forgejsNativeStartupGate === true &&
      typeof C.lookup('nmc_Minecraft_startGame') === 'function' &&
      typeof C.lookup('nmc_Minecraft_refreshResources') === 'function') {
    var startup = C.startup = { entered: false, released: false, resume: null };
    startup.beforeResources = new Promise(function (resolve) { startup.resourcesReady = resolve; });
    startup.finished = new Promise(function (resolve) { startup.finish = resolve; });
    startup.release = function () {
      if (startup.released) return;
      startup.released = true;
      if (startup.resume) { var resume = startup.resume; startup.resume = null; resume(); }
    };
    C.wrap('nmc_Minecraft_startGame', function (original) {
      return function (game) {
        if (!startup.entered) {
          startup.entered = true;
          var current = C.lookup('jl_Thread_currentThread');
          if (typeof current === 'function') startup.clientThread = current();
          setTimeout(startup.release, 30000);
        }
        try {
          var result = original(game);
          if (!$rt_suspending()) { startup.resourcesReady(false); startup.finish(true); }
          return result;
        } catch (error) {
          startup.error = error;
          startup.resourcesReady(false);
          startup.finish(false);
          throw error;
        }
      };
    });
    C.wrap('nmc_Minecraft_refreshResources', function (original) {
      return function (game) {
        var entering = !$rt_resuming();
        if (!entering) {
          var thread = $rt_nativeThread();
          entering = thread.pop() === 1;
          // At this checkpoint no native callee has started yet.
          if (entering) thread.status = 0;
        }
        if (entering && startup.entered && !startup.released && game && game.$mcResourceManager && game.$defaultResourcePacks) {
          $rt_suspend(function (resume) { startup.resume = resume; startup.resourcesReady(true); });
          $rt_nativeThread().push(1);
          return;
        }
        var result = original(game);
        if ($rt_suspending()) $rt_nativeThread().push(0);
        return result;
      };
    });
  }

  /**
   * Wrap a *virtual* method, the way the client actually dispatches one.
   *
   * Rebinding a global function only reaches the call sites that name it: the
   * client's own class metadata captured every method once, at load time, in
   * $rt_wrapFunction3(...), and dispatch goes obj.$drawScreen(...) through the
   * prototype. So GuiMainMenu.drawScreen — drawn through $currentScreen in
   * EntityRenderer — never sees a wrapper installed on the global name, while a
   * direct call like GuiIngame.renderPlayerStats does. This replaces the
   * prototype entry instead, which is the object dispatch reads.
   */
  C.wrapMethod = function (jsClass, method, factory) {
    if (typeof jsClass !== 'string' || typeof method !== 'string' || typeof factory !== 'function') {
      return 'wrapMethod: bad arguments';
    }
    var cls = null;
    try { cls = eval(jsClass); } catch (e) { cls = null; }
    if (typeof cls !== 'function' || !cls.prototype) return 'wrapMethod: no class named ' + jsClass;
    var original = cls.prototype[method];
    if (typeof original !== 'function') {
      return 'wrapMethod: ' + jsClass + '.prototype.' + method + ' is not a function';
    }
    var replacement;
    try {
      replacement = factory(original);
    } catch (e) {
      return 'wrapMethod: factory failed: ' + (e && e.message ? e.message : String(e));
    }
    if (typeof replacement !== 'function') return 'wrapMethod: the factory did not answer a function';
    cls.prototype[method] = replacement;
    C.wrappedMethods = C.wrappedMethods || {};
    C.wrappedMethods[jsClass + '.' + method] = true;
    return 'wrapped';
  };

  C.wrap('nmc_Minecraft_drawSplashScreen', function (original) {
    return function () {
      var result = original.apply(this, arguments);
      if (!$rt_suspending() && !window.__forgejsNativeSplashDrawn) {
        window.__forgejsNativeSplashDrawn = true;
        if (window.__forgejsSplash) window.__forgejsSplash.nativeSplashDrawn();
      }
      return result;
    };
  });

  // The first native screen can be the mandatory first-run disclaimer.
  ['nmcg_GuiMainMenu', 'npmg_GuiScreenDisclaimer'].forEach(function (name) {
    C.wrapMethod(name, '$drawScreen', function (original) {
      return function () {
        var result = original.apply(this, arguments);
        if (!$rt_suspending() && window.__forgejsSplash) window.__forgejsSplash.titleReady();
        return result;
      };
    });
  });

  /**
   * Swap a client binding for the duration of one call, and give it back.
   *
   * A Mixin @Redirect edits *one instruction* inside the target method. This build
   * has no instructions, but it does have late-bound names: a call inside a method
   * body looks its callee up when it runs, which is the same reason wrap can reach
   * it at all. So the honest equivalent is to put a different function under that
   * name while the target method runs and restore the real one after: exact for a
   * method with one call site, which is the case a mod's @Redirect is written for.
   *
   * Two shapes, because the client has two: a prototype entry (obj.$m) and a
   * scope-level function (nmc_Owner_name($this, ...)). restore() is idempotent and
   * swallows its own failure: a redirect that cannot be undone must not also take
   * down the frame that ran it.
   */
  C.swap = function (address, replacement) {
    var restore = function () {};
    if (!address || typeof replacement !== 'function') return restore;
    if (address.kind === 'virtual') {
      var cls = null;
      try { cls = eval(address.jsClass); } catch (e) { cls = null; }
      var proto = cls && cls.prototype;
      if (!proto) return restore;
      var previous = proto[address.key];
      proto[address.key] = replacement;
      var done = false;
      restore = function () {
        if (done) return;
        done = true;
        try { proto[address.key] = previous; } catch (e) { /* the frame is over */ }
      };
      return restore;
    }
    if (address.kind !== 'static' || typeof address.name !== 'string') return restore;
    var before = C.lookup(address.name);
    try {
      eval(address.name + ' = replacement');
    } catch (e) {
      return restore;
    }
    var undone = false;
    restore = function () {
      if (undone) return;
      undone = true;
      try { eval(address.name + ' = before'); } catch (e) { /* the frame is over */ }
    };
    return restore;
  };

  /**
   * Run the loader once per HUD frame.
   *
   * This is the same place Forge fires RenderGameOverlayEvent: inside the
   * client's own render, where the frame's ScaledResolution and the player both
   * exist. The wrapper calls the client's code first and unchanged, then hands
   * the frame to the page — after checking the frame did not suspend, because a
   * suspended frame is resumed by the client's own scheduler and must not have
   * work added under it.
   */
  C.hookFrame = function (name) {
    return C.wrap(name, function (original) {
      return function ($this, $partialTicks) {
        var out = original($this, $partialTicks);
        var busy = false;
        try {
          busy = typeof $rt_suspending === 'function' && $rt_suspending();
        } catch (e) {
          busy = true;
        }
        if (!busy) {
          try {
            if (typeof window.forgejsRenderFrame === 'function') window.forgejsRenderFrame($this, $partialTicks);
          } catch (e) {
            C.frameErrors = (C.frameErrors || 0) + 1;
            C.frameError = 'frame: ' + (e && e.message ? e.message : String(e));
          }
        }
        return out;
      };
    });
  };

  C.hookCustomPayload = function (accepts, receive, report) {
    return C.wrap('nmcn_NetHandlerPlayClient_handleCustomPayload', function (original) {
      return customPayloadHook(original, nmnps_SPacketCustomPayload_getChannelName,
        nmnps_SPacketCustomPayload_getBufferData, accepts, receive, report, 1048576);
    });
  };

  C.hookRemoteForge = function (createSession) {
    var sessions = new WeakMap();
    function isRemote(handler) {
      return handler?.$netManager0 instanceof nles_WebSocketNetworkManager && !handler.$isIntegratedServer;
    }
    var payloadHook = C.wrap('nmcn_NetHandlerPlayClient_handleCustomPayload', function (original) {
      return customPayloadHook(original, nmnps_SPacketCustomPayload_getChannelName,
        nmnps_SPacketCustomPayload_getBufferData, function (channel, handler) {
          return isRemote(handler) && (channel === 'FML|HS' || sessions.has(handler));
        }, function (channel, bytes, handler) {
          var session = sessions.get(handler);
          if (!session) {
            var pending = [], active = false, stopped = false;
            function pump() {
              if (active || stopped || !pending.length) return;
              active = true;
              var entry = pending.shift(), packet;
              setTimeout(function () {
                if (stopped || handler.$netManager0.$clientDisconnected) return;
                try { $rt_startThread(function () {
                  if (!packet) {
                    var raw = inb_Unpooled_buffer0(entry.raw, entry.raw.data.length);
                    if ($rt_suspending()) return;
                    raw.$writerIndex1 = entry.raw.data.length;
                    packet = nmnpc_CPacketCustomPayload__init_1($rt_str(entry.channel), nmn_PacketBuffer__init_(raw));
                  }
                  return nmcn_NetHandlerPlayClient_sendPacket(handler, packet);
                }, function (result) {
                  active = false;
                  if (result instanceof Error) session.reject(result.message);
                  else pump();
                }); } catch (error) { session.reject(error.message); }
              }, 0);
            }
            session = createSession(function (outbound) {
              if (outbound.bytes.length > 32767) throw new Error('FML client payload is too large');
              pending.push({ channel: outbound.channel, raw: $rt_createByteArrayFromData(new Int8Array(outbound.bytes)) });
              pump();
            }, function (reason) {
              if (stopped) return;
              stopped = true; pending.length = 0;
              setTimeout(function () {
                if (handler.$netManager0.$clientDisconnected) return;
                var text = nmut_TextComponentString__init_($rt_str('Forge login rejected: ' + reason));
                $rt_startThread(function () {
                  return nles_WebSocketNetworkManager_closeChannel(handler.$netManager0, text);
                });
              }, 0);
            }, validateRemoteRegistries);
            sessions.set(handler, session);
          }
          return session.receive({ channel: channel, bytes: bytes });
        }, function (error) { fail('remote Forge payload', error); }, 1048576, null,
        function (channel) { return channel === 'FML|HS' || channel === 'FML|MP' || channel === 'REGISTER' || channel === 'UNREGISTER'; });
    });
    if (payloadHook !== 'wrapped') return payloadHook;
    var join = nmnps_SPacketJoinGame.prototype.$processPacket;
    if (typeof join !== 'function') return 'remote Forge: missing native Join Game dispatch';
    nmnps_SPacketJoinGame.prototype.$processPacket = function (handler) {
      var session = !$rt_resuming() && sessions.get(handler);
      if (session && !session.canJoin()) { session.reject('Join Game arrived before FML completed'); return; }
      return join.apply(this, arguments);
    };
    return 'wrapped';
  };

  // Do not remap global client registries for a remote server. Accept only
  // known entries already assigned exactly the IDs the server will transmit.
  function validateRemoteRegistries(snapshot) {
    var registries = {
      'minecraft:blocks': nmb_Block_REGISTRY, 'minecraft:items': nmi_Item_REGISTRY,
      'minecraft:potions': nmp_Potion_REGISTRY, 'minecraft:biomes': nmwb_Biome_REGISTRY,
      'minecraft:soundevents': nmu_SoundEvent_REGISTRY, 'minecraft:potiontypes': nmp_PotionType_REGISTRY,
      'minecraft:enchantments': nme_Enchantment_REGISTRY, 'minecraft:entities': nme_EntityList_field_191308_b,
      'minecraft:recipes': nmic_CraftingManager_field_193380_a
    };
    var missing = [];
    for (var [name, entry] of snapshot) {
      if (name === 'minecraft:dataserializers' && !entry.ids.size && !entry.dummied.size && !entry.overrides.size) continue;
      if (name === 'minecraft:villagerprofessions' && !entry.dummied.size && !entry.overrides.size) {
        var professions = ['farmer', 'librarian', 'priest', 'smith', 'butcher', 'nitwit'];
        for (var [profession, professionId] of entry.ids) {
          if (!professions[professionId] || profession !== 'minecraft:' + professions[professionId]) missing.push(profession);
        }
        continue;
      }
      var registry = registries[name];
      if (!registry || entry.dummied.size || entry.overrides.size) { missing.push(name); continue; }
      for (var [key, id] of entry.ids) {
        var object = nmur_RegistryNamespaced_getObjectById(registry, id);
        var location = object && nmur_RegistryNamespaced_getNameForObject(registry, object);
        if (!location || $rt_ustr(location.$resourceDomain) + ':' + $rt_ustr(location.$resourcePath) !== key) { missing.push(name + '/' + key); break; }
      }
    }
    return missing;
  }

  C.sendForgePayloadToServer = function (channel, bytes) {
    var connection = mc()?.$player?.$connection;
    if (!connection) throw new Error('network: no connected client player');
    if (!modPayloadChannel(channel) || bytes.length > 32767) throw new Error('network: invalid client custom payload');
    var payload = $rt_createByteArrayFromData(new Int8Array(bytes)), packet;
    setTimeout(function () {
      if (mc()?.$player?.$connection !== connection) return;
      try {
        $rt_startThread(function () {
          if (!packet) {
            var nativeBuffer = inb_Unpooled_buffer0(payload, bytes.length);
            if ($rt_suspending()) return;
            nativeBuffer.$writerIndex1 = bytes.length;
            packet = nmnpc_CPacketCustomPayload__init_1($rt_str(channel), nmn_PacketBuffer__init_(nativeBuffer));
          }
          return nmcn_NetHandlerPlayClient_sendPacket(connection, packet);
        }, function (result) { if (result instanceof Error) fail('client custom payload', result); });
      } catch (error) { fail('client custom payload', error); }
    }, 0);
  };

  /* The bundled client's Runnable overload discards the future. Its Callable
   * path returns it, as Minecraft's original API promises for either overload. */
  C.scheduleRunnable = function (game, runnable) {
    return nmc_Minecraft_addScheduledTaskFuture(game, nlef_Executors_callable(runnable));
  };

  /* ---------- tooltips ----------
   * Forge fires RenderTooltipEvent.PostText from GuiScreen.drawHoveringText, at the
   * point where the client has drawn its own box and a mod may add to it. This
   * build has the same two functions under their MCP names — renderToolTip is
   * handed the ItemStack, drawHoveringText is handed the lines and the box — so
   * the same seam exists: remember the stack the client is drawing, then report
   * the box it just drew.
   *
   * The width and height are Forge's own definition (GuiUtils.drawHoveringText):
   * the widest line, and the height of the box, both measured with the client's own
   * FontRenderer — the font the box was drawn with. The client does not hand those
   * two numbers out, and a constant would put the mod's numbers somewhere the
   * tooltip is not. If the font cannot answer, nothing is posted and the reason is
   * kept: a tooltip in the wrong place is worse than a missing one. */
  var tooltip = { stack: null, posts: 0, drawn: 0, error: null, hooked: null, since: null };

  function memberName(cls, member, wanted) {
    for (var n = -1; n < 10; n++) {
      var name = cls + '_' + member + (n < 0 ? '' : String(n));
      var fn = C.lookup(name);
      if (typeof fn !== 'function') continue;
      if (wanted === undefined || fn.length - 1 === wanted) return name;
    }
    return null;
  }

  C.tooltipState = function () {
    return { posts: tooltip.posts, drawn: tooltip.drawn, error: tooltip.error, hooked: tooltip.hooked,
      since: tooltip.since, changed: tooltip.changed };
  };

  /** Match this client's drawHoveringText box, not the cursor that requested it. */
  function tooltipBox(screen, lines, mouseX, mouseY) {
    var font = screen && screen.$fontRendererObj0;
    var size = lines && typeof lines.$size === 'function' ? lines.$size() : 0;
    if (!font || !size || typeof lines.$get2 !== 'function') return null;
    var width = 0;
    for (var i = 0; i < size; i++) {
      var line = lines.$get2(i);
      if ($rt_suspending()) return null;
      width = Math.max(width, nmcg_FontRenderer_getStringWidth(font, line));
    }
    var height = size > 1 ? 10 + (size - 1) * 10 : 8;
    var x = (mouseX + 12) | 0, y = (mouseY - 12) | 0;
    if (x + width > screen.$width7) x -= 28 + width;
    if (y + height + 6 > screen.$height10) y = screen.$height10 - height - 6;
    return { x: x, y: y, width: width, height: height, font: font };
  }

  /* What the lines said before and after a listener ran: size alone misses a
   * replaced line, and the report must not claim a mod drew something it did not. */
  function tooltipDigest(lines) {
    var size = lines && typeof lines.$size === 'function' ? lines.$size() : 0;
    var parts = [];
    for (var i = 0; i < size; i++) {
      var value = lines.$get2(i);
      if (typeof value === 'string') parts.push(value);
      else if (value == null) parts.push('');
      else if (typeof value.$toString === 'function') parts.push(String(value.$toString()));
      else parts.push(String(value));
    }
    return size + '|' + parts.join('|');
  }

  C.hookTooltip = function () {
    if (tooltip.hooked) return tooltip.hooked;
    /* the stack arrives on renderToolTip; the box is drawn in drawHoveringText */
    var renderName = memberName('nmcg_GuiScreen', 'renderToolTip', 3);
    var drawnName = memberName('nmcg_GuiScreen', 'drawHoveringText', 3);
    if (!renderName || !drawnName) {
      tooltip.error = 'this build has no GuiScreen.renderToolTip/drawHoveringText pair';
      return (tooltip.hooked = 'no tooltip functions');
    }
    var remember = C.wrap(renderName, function (original) {
      return function ($this, $stack, $x, $y) {
        var thread = $rt_nativeThread();
        var item = $rt_resuming() ? thread.pop() : $stack;
        var previous = tooltip.stack;
        tooltip.stack = item || null;
        try {
          var result = original($this, $stack, $x, $y);
          if ($rt_suspending()) thread.push(item);
          return result;
        } finally { tooltip.stack = previous; }
      };
    });
    if (remember !== 'wrapped') {
      tooltip.error = 'renderToolTip: ' + remember;
      return (tooltip.hooked = 'not hooked');
    }
    /* Inventory calls the captured virtual entry; creative and recipe screens
     * also call the base implementation directly. Route both through one hook. */
    var hookedRender = C.lookup(renderName);
    var virtual = C.wrapMethod('nmcg_GuiScreen', '$renderToolTip', function () {
      return function (stack, x, y) { return hookedRender(this, stack, x, y); };
    });
    if (virtual !== 'wrapped') tooltip.error = 'virtual renderToolTip: ' + virtual;
    var verdict = C.wrap(drawnName, function (original) {
      return function ($this, $lines, $x, $y) {
        var thread = $rt_nativeThread();
        var args = $rt_resuming() ? thread.pop() : [$this, $lines, $x, $y];
        /* Forge fires ItemTooltipEvent while the stack's lines are built; this
         * path has them by the time the box draws, so the event goes out here —
         * before the draw, so a listener's lines are the ones drawn. */
        tooltip.changed = false;
        if (!$rt_resuming() && tooltip.stack && typeof C.postItemTooltip === 'function') {
          try {
            var before = tooltipDigest(args[1]);
            C.withoutFrameBudget(function () {
              C.postItemTooltip(tooltip.stack, args[1], args[0]);
            });
            tooltip.changed = tooltipDigest(args[1]) !== before;
          } catch (e) {
            tooltip.error = 'item tooltip: ' + (e && e.message ? e.message : String(e));
            if (window.console) window.console.warn('[forgejs] ' + tooltip.error);
          }
          if ($rt_suspending()) { thread.push(args); return; }
        }
        var out = original($this, $lines, $x, $y);
        if ($rt_suspending()) { thread.push(args); return out; }
        if (!tooltip.stack) return out;
        try {
          var box = C.withoutFrameBudget(function () { return tooltipBox.apply(null, args); });
          if (!box) return out;
          tooltip.drawn++;
          if (typeof window.forgejsRenderTooltip === 'function') {
            window.forgejsRenderTooltip(tooltip.stack, args[1], box.x, box.y, box.width, box.height, box.font);
            tooltip.posts++;
          }
        } catch (e) {
          tooltip.error = 'tooltip: ' + (e && e.message ? e.message : String(e));
          if (window.console) window.console.warn('[forgejs] ' + tooltip.error);
        }
        return out;
      };
    });
    tooltip.hooked = verdict + ' (' + drawnName + ')';
    return tooltip.hooked;
  };

  /* ---------- what the mod's own frame drew ----------
   * A frame that draws nothing and a frame that drew somewhere nobody can see are
   * both silent, and the menu cannot tell them apart from the outside. This records
   * the blits a mod makes through the client's own drawTexturedModalRect while a
   * half of the food event is running, so the report can say which one happened and
   * with what numbers. It records; it never draws.
   */
  var trace = { on: false, hooked: null, rects: [], calls: 0 };

  C.traceState = function () {
    return { hooked: trace.hooked, rects: trace.rects.slice(), calls: trace.calls };
  };

  C.startTrace = function () {
    trace.rects = [];
    trace.calls = 0;
    trace.on = true;
  };

  C.stopTrace = function () {
    trace.on = false;
    return trace.rects.slice();
  };

  /* [x, y, u, v, w, h] out of a call, dropping the receiver when it has one */
  function recordDraw(args, skip) {
    var list = Array.prototype.slice.call(args, skip || 0);
    trace.calls++;
    trace.rects.push([list[0] | 0, list[1] | 0, list[2] | 0, list[3] | 0, list[4] | 0, list[5] | 0]);
  }

  C.hookDrawTrace = function () {
    if (trace.hooked) return trace.hooked;
    var reasons = [];
    var names = ['nmcg_Gui_drawTexturedModalRect', 'nmcg_Gui_drawTexturedModalRect1'];
    for (var i = 0; i < names.length; i++) {
      var name = names[i];
      if (typeof C.lookup(name) !== 'function') continue;
      var verdict = C.wrap(name, function (original) {
        /* the replacement keeps the original's arity: this build tells its two
         * drawTexturedModalRect overloads apart by how many parameters they declare,
         * and a wrapper with the wrong count would make them indistinguishable */
        if (original.length === 6) {
          return function (a, b, c, d, e, f) {
            if (trace.on) recordDraw(arguments, 0);
            return original.apply(null, arguments);
          };
        }
        return function ($this, x, y, u, v, w, h) {
          if (trace.on) recordDraw(arguments, 1);
          return original($this, x, y, u, v, w, h);
        };
      });
      reasons.push(name.replace('nmcg_Gui_', '') + ': ' + verdict);
    }
    trace.hooked = reasons.length ? reasons.join(', ') : 'no drawTexturedModalRect in this build';
    return trace.hooked;
  };

  /* ---------- the loader's own line on the title screen ----------
   * Forge draws one line on the title screen saying which loader is running and
   * how many mods it has. That line is the only thing on a modded title screen
   * that answers "is any of this real", so the port draws its own, with the
   * client's own font, in the same yellow, one line above the copyright — the
   * bottom of the screen the client leaves empty.
   */
  var titleLine = { text: null, drawn: 0, error: null, hooked: null };

  C.titleLineState = function () {
    return {
      text: titleLine.text, drawn: titleLine.drawn, error: titleLine.error,
      hooked: titleLine.hooked, x: titleLine.x, y: titleLine.y
    };
  };

  C.setTitleLine = function (text) {
    titleLine.text = typeof text === 'string' && text ? text : null;
    return titleLine.text;
  };

  /* the drawing itself, so it can be exercised on its own: a screen with a font
   * and a size is all this needs, and everything it uses is the client's */
  /* the client's string methods take a java String (a jl_String with a
   * $characters.data), not a JS string: handing one a JS string is what made the
   * first version of this line fail inside FontRenderer.getStringWidth and draw
   * nothing at all, silently, because the throw was caught and reported as text
   * nobody was looking at. $rt_str is the client's own JS -> String conversion. */
  function javaString(js) {
    if (js === null || js === undefined) return js;
    var make = C.lookup('$rt_str');
    if (typeof make === 'function') return make(String(js));
    return js;
  }

  function drawTitleLine(screen) {
    if (!screen || !titleLine.text) return false;
    var font = screen.$fontRendererObj0 || screen.$fontRenderer || screen.$fontRendererObj;
    if (!font) { titleLine.error = 'the title screen has no font renderer yet'; return false; }
    var widthFn = C.lookup('nmcg_FontRenderer_getStringWidth');
    var drawFn = C.lookup('nmcg_Gui_drawString');
    if (typeof widthFn !== 'function' || typeof drawFn !== 'function') {
      titleLine.error = 'no FontRenderer.getStringWidth / Gui.drawString in this build';
      return false;
    }
    var text = javaString(titleLine.text);
    var w = widthFn(font, text) | 0;
    var x = (screen.$width7 | 0) - w - 2;
    var y = (screen.$height10 | 0) - 20;
    drawFn(screen, font, text, x, y, 0xFFFF55);
    titleLine.drawn++;
    titleLine.x = x;
    titleLine.y = y;
    return true;
  }

  C.drawTitleLine = function (screen) {
    try {
      return drawTitleLine(screen);
    } catch (e) {
      titleLine.error = 'title line: ' + (e && e.message ? e.message : String(e));
      return false;
    }
  };

  C.hookTitleLine = function () {
    if (titleLine.hooked) return titleLine.hooked;
    /* the *virtual* seam: this screen is drawn as $currentScreen.$drawScreen(..),
     * so the prototype entry the client captured at load time is what has to be
     * replaced — the global function name is only used by direct calls */
    var verdict = C.wrapMethod('nmcg_GuiMainMenu', '$drawScreen', function (original) {
      return function (mouseX, mouseY, partialTicks) {
        var out = original.call(this, mouseX, mouseY, partialTicks);
        var busy = false;
        try { busy = typeof $rt_suspending === 'function' && $rt_suspending(); } catch (e) { busy = true; }
        if (!busy) {
          try {
            drawTitleLine(this);
          } catch (e) {
            titleLine.error = 'title line: ' + (e && e.message ? e.message : String(e));
            if (window.console) window.console.warn('[forgejs] ' + titleLine.error);
          }
        }
        return out;
      };
    });
    titleLine.hooked = verdict + ' (nmcg_GuiMainMenu.prototype.$drawScreen)';
    return titleLine.hooked;
  };

  /**
   * Run the mod's own draw *between* the client's own HUD passes.
   *
   * Forge fires RenderGameOverlayEvent.Pre(FOOD) just before the food row and
   * Post(FOOD) just after it, which is why a food overlay's exhaustion underlay ends up
   * *behind* the hunger icons and its saturation overlay in front of them. Firing
   * both after the whole overlay — which one hook on renderGameOverlay can only do
   * — puts the underlay on top of the icons, where it hides them.
   *
   * renderPlayerStats is the pass that draws health, armour, food and air in this
   * build, so a wrapper around it is the same seam.
   */
  C.hookStats = function (name, pre, post) {
    return C.wrap(name, function (original) {
      return function ($this, $resolution) {
        if (typeof pre === 'function') {
          try { pre($this, $resolution); } catch (e) {
            C.statsPreError = 'pre: ' + (e && e.message ? e.message : String(e));
            /* the page keeps this in the run, so the menu can name the symbol
             * instead of the half just going quiet */
            if (typeof window.forgejsStatsError === 'function') window.forgejsStatsError('pre', e);
          }
        }
        var out = original($this, $resolution);
        var busy = false;
        try { busy = typeof $rt_suspending === 'function' && $rt_suspending(); } catch (e) { busy = true; }
        if (!busy && typeof post === 'function') {
          try { post($this, $resolution); } catch (e) {
            C.statsPostError = 'post: ' + (e && e.message ? e.message : String(e));
            if (typeof window.forgejsStatsError === 'function') window.forgejsStatsError('post', e);
          }
        }
        return out;
      };
    });
  };

  /**
   * The resolution a HUD pass was handed, as plain numbers.
   *
   * renderPlayerStats is given the frame's ScaledResolution; the page needs the
   * same object to hand the event, and these three numbers are what it reports.
   */
  var scaleMembers = null;

  C.resolutionOf = function (resolution) {
    if (!resolution) return null;
    if (!scaleMembers) {
      scaleMembers = {
        width: memberName('nmcg_ScaledResolution', 'getScaledWidth', 0),
        height: memberName('nmcg_ScaledResolution', 'getScaledHeight', 0),
        factor: memberName('nmcg_ScaledResolution', 'getScaleFactor', 0)
      };
    }
    if (!scaleMembers.width || !scaleMembers.height) return null;
    try {
      return {
        resolution: resolution,
        scaledWidth: C.lookup(scaleMembers.width)(resolution) | 0,
        scaledHeight: C.lookup(scaleMembers.height)(resolution) | 0,
        scaleFactor: scaleMembers.factor ? (C.lookup(scaleMembers.factor)(resolution) | 0) : 1
      };
    } catch (e) {
      return null;
    }
  };

  /* ---------- screens, from the page ----------
   *
   * A screen is a class plus a button list, and the client's own displayGuiScreen does the rest:
   * it closes the old screen, sizes the new one and calls its initGui. So the client's menus can
   * be opened by name from outside, which is what a launcher needs to put "Options" somewhere
   * other than the pause menu.
   *
   * The rule is *when*, not whether. A screen's constructor and initGui are resumable, and
   * TeaVM's scheduler only resumes work that was started on the game's own thread: calling this
   * from a click handler or a timer can leave a screen half built and the scheduler holding a
   * pointer nobody will pop. So a request is queued, and answered at the end of the next frame —
   * one frame later than asking, and on the thread that can actually finish it.
   *
   * The constructors differ (GuiOptions takes a parent and the settings, GuiMainMenu takes
   * nothing, several classes have no constructor at all), so the arity of the class's own init
   * decides the arguments rather than a table that would rot.
   */
  var SCREEN_ALIASES = {
    mainmenu: 'nmcg_GuiMainMenu',
    options: 'nmcg_GuiOptions',
    video: 'nmcg_GuiVideoSettings',
    controls: 'nmcg_GuiControls',
    language: 'nmcg_GuiLanguage',
    sounds: 'nmcg_GuiScreenOptionsSounds',
    skins: 'nmcg_GuiCustomizeSkin',
    resourcepacks: 'nmcg_GuiScreenResourcePacks',
    multiplayer: 'nmcm_GuiMultiplayer',
    profile: 'nlep_GuiScreenEditProfile',
    achievements: 'nmcg_GuiAchievements'
  };

  var screens = C.screens = {
    pending: null, opened: 0, hosted: null, error: null,
    skipped: 0, skip: window.__forgejsSkipProfile !== false, hooked: null
  };

  function screenClass(name) {
    var clsName = SCREEN_ALIASES[name] || name;
    var cls = null;
    try { cls = eval(clsName); } catch (e) { cls = null; }
    return typeof cls === 'function' ? { name: clsName, cls: cls } : null;
  }

  /* what a class's constructor wants, read off the function it compiles to */
  function initOf(clsName) {
    var suffixes = ['__init_', '__init_0', '__init_1', '__init_2', '__init_3'];
    var best = null;
    for (var i = 0; i < suffixes.length; i++) {
      var fn = C.lookup(clsName + suffixes[i]);
      if (typeof fn !== 'function') continue;
      var params = (fn.length | 0) - 1;      /* the receiver is the first parameter */
      if (params < 0 || params > 2) continue;
      if (!best || params < best.params) best = { fn: fn, params: params };
    }
    return best;
  }

  /** Can this screen be opened from here? A name that resolves and builds. */
  C.canOpen = function (name) {
    var found = screenClass(String(name || ''));
    if (!found) return false;
    var init = initOf(found.name);
    return !init || init.params <= 2;
  };

  /** Queue a screen by alias or js class name. Answered at the end of the next frame. */
  C.openScreen = function (name) {
    var found = screenClass(String(name || ''));
    if (!found) { screens.error = 'no screen named ' + name; return false; }
    screens.pending = found;
    return true;
  };

  var modScreenActions = Object.create(null);
  // Only enable actions backed by a host implementation. Arbitrary JAR GUI
  // subclasses and live unloading are not supported by the client adapter.
  C.registerModScreenActions = function (id, actions) {
    if (typeof id !== 'string' || !id || !actions) throw new TypeError('Expected mod id and actions');
    modScreenActions[id] = actions;
    return function () { if (modScreenActions[id] === actions) delete modScreenActions[id]; };
  };

  function decodeModLogo(url, ready) {
    if (typeof url !== 'string' || !/^data:image\/(?:png|jpeg|gif|webp);base64,/i.test(url)) return;
    var img = new Image();
    img.onload = function () {
      try {
        var scale = Math.min(1, 200 / img.naturalWidth, 65 / img.naturalHeight);
        var canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.floor(img.naturalHeight * scale));
        var ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        ready({ width: canvas.width, height: canvas.height,
          pixels: ctx.getImageData(0, 0, canvas.width, canvas.height).data });
      } catch (e) { fail('decode mod logo', e); }
    };
    img.src = url;
  }

  /* Forge's GuiModList, hosted as a native GuiScreen. All rendering and
   * widget input run from the client's own frame/input callbacks. */
  function createModsScreen(parent) {
    var port = window.ForgeJS.require('tools/forgejs/forge/gui/mod-list.js');
    var launch = window.__forgejsRun;
    var reports = launch && launch.mods || [];
    var entries = (window.__forgejsMods || []).map(function (mod) {
      var id = mod.id || mod.modid;
      var report = reports.find(function (item) { return mod.mainClass && item.mainClass === mod.mainClass; })
        || reports.find(function (item) { return id && item.id === id; });
      var error = report ? report.error : launch && launch.error;
      return Object.assign({}, mod, { state: error ? 'Errored: ' + error : report ? 'Loaded' : 'Not loaded' });
    });
    var model = new port.ModList(entries);
    var screen = new nmcg_GuiScreen();
    var widgets = {}, search = null, bounds = null, mouseX = 0, mouseY = 0, infoCount = 0;
    var logo = null, logoRequest = null, texture = null;
    var native = {};
    ['nmcg_GuiScreen_drawDefaultBackground', 'nmcg_GuiScreen_drawScreen', 'nmcg_Gui_drawRect',
      'nmcg_Gui_drawString', 'nmcg_Gui_drawCenteredString', 'nmcg_GuiTextField_drawTextBox',
      'nmcg_GuiTextField_updateCursorCounter', 'nmcg_GuiTextField_setFocused', 'nmcg_GuiTextField_setText',
      'nmcg_GuiTextField_mouseClicked', 'nmcg_GuiTextField_textboxKeyTyped', 'nmcg_GuiButton__init_',
      'nmcg_GuiTextField__init_', 'ju_ArrayList_add',
      'nmcrt_DynamicTexture__init_0', 'nmcrt_DynamicTexture_updateDynamicTexture',
      'nmcrt_AbstractTexture_deleteGlTexture', 'nmcrt_AbstractTexture_getGlTextureId',
      'nleo_GlStateManager_bindTexture', 'nleo_GlStateManager_color', 'nleo_GlStateManager_enableBlend',
      'nmcg_Gui_drawModalRectWithCustomSizedTexture'].forEach(function (name) {
      var fn = C.lookup(name);
      if (typeof fn !== 'function') throw new Error('missing native mod screen member ' + name);
      native[name] = fn;
    });
    var baseMouse = screen.$mouseClicked, baseInput = screen.$handleMouseInput;
    function step(ops) {
      var frame = $rt_resuming() ? $rt_nativeThread().pop() : { ops: ops(), index: 0 };
      for (; frame.index < frame.ops.length; frame.index++) {
        frame.ops[frame.index]();
        if ($rt_suspending()) { $rt_nativeThread().push(frame); return; }
      }
    }
    function operation(name, args) { return function () { return native[name].apply(null, args); }; }
    function availableRows() { return Math.max(1, Math.floor((bounds.bottom - bounds.top) / port.ROW)); }
    function clamp(value, max) { return Math.max(0, Math.min(value, Math.max(0, max))); }
    function chooseButton(id) {
      if (id === 6) screens.pending = { name: 'mod-list parent', instance: parent };
      else if ((id === 20 || id === 21) && model.selected) {
        var mod = model.selected, actions = modScreenActions[mod.id];
        if (!actions) return;
        try {
          if (id === 20 && typeof actions.createConfigGui === 'function' &&
              (!actions.hasConfigGui || actions.hasConfigGui())) {
            screens.pending = { name: 'mod config', create: function () {
              var config = actions.createConfigGui(screen);
              if (!(config instanceof nmcg_GuiScreen)) throw new TypeError('Config factory must return an initialized native GuiScreen');
              return config;
            }, initialized: true };
          } else if (id === 21 && mod.state !== 'Disabled' && mod.state !== 'Disabled on restart' &&
                     typeof actions.disable === 'function' && actions.disable(mod) === true) {
            mod.state = actions.restartRequired ? 'Disabled on restart' : 'Disabled';
          }
        } catch (e) { fail('mod screen action', e); }
      }
      else if (id >= 24 && id <= 26) {
        model.refresh(model.filter, id - 24);
        model.scroll = 0;
      }
    }
    screen.$forgejsModList = model;
    screen.$initGui = function () {
      step(function () {
        var preferred = model.all.reduce(function (w, mod) {
          return Math.max(w, port.title(mod).length * 6 + 10, String(mod.version || '').length * 6 + 40);
        }, 110);
        bounds = port.layout(screen.$width7, screen.$height10, Math.min(preferred, 150, Math.max(70, (screen.$width7 / 2 | 0) - 10)));
        widgets = {};
        search = new nmcg_GuiTextField();
        var ops = [];
        bounds.buttons.forEach(function (args) {
          var button = new nmcg_GuiButton();
          widgets[args[0]] = button;
          ops.push(operation('nmcg_GuiButton__init_', [button, args[0], args[1], args[2], args[3], 20, javaString(args[4])]));
          ops.push(operation('ju_ArrayList_add', [screen.$buttonList, button]));
        });
        ops.push(operation('nmcg_GuiTextField__init_', [search, 0, screen.$fontRendererObj0].concat(bounds.search)));
        ops.push(operation('nmcg_GuiTextField_setText', [search, javaString(model.filter)]));
        ops.push(operation('nmcg_GuiTextField_setFocused', [search, 1]));
        return ops;
      });
    };
    screen.$actionPerformed = function (button) { if (button.$enabled1) chooseButton(button.$id1); };
    screen.$mouseClicked = function (x, y, button) {
      step(function () {
        var ops = [];
        if (button === 0 && x >= bounds.left && x < bounds.right && y >= bounds.top && y < bounds.bottom) {
          model.select(model.scroll + Math.floor((y - bounds.top) / port.ROW));
        }
        ops.push(operation('nmcg_GuiTextField_mouseClicked', [search, x, y, button]));
        var s = bounds.search;
        if (button === 1 && x >= s[0] && x < s[0] + s[2] && y >= s[1] && y < s[1] + s[3]) {
          ops.push(operation('nmcg_GuiTextField_setText', [search, javaString('')]));
        }
        if (typeof baseMouse === 'function') ops.push(function () { baseMouse.call(screen, x, y, button); });
        return ops;
      });
    };
    screen.$keyTyped = function (ch, key) {
      if (key === 1) { chooseButton(6); return; }
      return native.nmcg_GuiTextField_textboxKeyTyped(search, ch, key);
    };
    screen.$updateScreen = function () { return native.nmcg_GuiTextField_updateCursorCounter(search); };
    screen.$handleMouseInput = function () {
      if (!$rt_resuming()) {
        var wheel = nle_Mouse_getEventDWheel();
        if (wheel && mouseY >= bounds.top && mouseY < bounds.bottom) {
          if (mouseX >= bounds.left && mouseX < bounds.right) model.scroll = clamp(model.scroll - wheel, model.rows.length - availableRows());
          if (mouseX >= bounds.infoLeft && mouseX < bounds.infoRight) {
            model.infoScroll = clamp(model.infoScroll - wheel * 3, infoCount - Math.floor((bounds.bottom - bounds.top - 12) / 10));
          }
        }
      }
      if (typeof baseInput === 'function') return baseInput.call(screen);
    };
    screen.$onGuiClosed = function () {
      step(function () {
        logo = logoRequest = null;
        var old = texture;
        texture = null;
        return old ? [operation('nmcrt_AbstractTexture_deleteGlTexture', [old])] : [];
      });
    };
    screen.$drawScreen = function (x, y, partialTicks) {
      step(function () {
        mouseX = x; mouseY = y;
        model.refresh($rt_ustr(search.$text1));
        model.scroll = clamp(model.scroll, model.rows.length - availableRows());
        var ops = [operation('nmcg_GuiScreen_drawDefaultBackground', [screen])];
        var b = bounds, font = screen.$fontRendererObj0;
        function rect(l, t, r, d, color) { if (l < r && t < d) ops.push(operation('nmcg_Gui_drawRect', [l, t, r, d, color | 0])); }
        function text(value, l, t, color, centered) {
          ops.push(operation(centered ? 'nmcg_Gui_drawCenteredString' : 'nmcg_Gui_drawString', [screen, font, javaString(value), l, t, color]));
        }
        function shorten(value, count) { return value.length > count ? value.slice(0, Math.max(1, count - 3)) + '...' : value; }
        function scrollbar(right, top, bottom, start, visible, total) {
          if (total <= visible || bottom <= top) return;
          var height = bottom - top, size = Math.min(height, Math.max(12, Math.floor(height * visible / total)));
          var at = top + Math.floor((height - size) * start / (total - visible));
          rect(right - 6, top, right, bottom, 0xff000000);
          rect(right - 6, at, right, at + size, 0xff808080);
          rect(right - 6, at, right - 1, at + size - 1, 0xffc0c0c0);
        }
        rect(b.left, b.top, b.right, b.bottom, 0x99000000);
        var visible = availableRows(), count = Math.max(1, Math.floor((b.listWidth - 12) / 6));
        model.rows.slice(model.scroll, model.scroll + visible).forEach(function (mod, i) {
          var top = b.top + i * port.ROW;
          if (top + 33 > b.bottom) return;
          if (mod === model.selected) {
            rect(b.left + 1, top, b.right - 7, top + 33, 0xff808080);
            rect(b.left + 2, top + 1, b.right - 8, top + 32, 0xff000000);
          }
          text(shorten(port.title(mod), count), b.left + 3, top + 2, 0xffffff);
          text(shorten(port.strip(mod.displayVersion || mod.version || ''), count), b.left + 3, top + 12, 0xcccccc);
          var children = model.childNames(mod).length;
          text(children ? children + ' child mods' : 'No child mods', b.left + 3, top + 22, 0xcccccc);
        });
        scrollbar(b.right, b.top, b.bottom, model.scroll, visible, model.rows.length);
        if (model.selected) {
          rect(b.infoLeft, b.top, b.infoRight, b.bottom, 0x99000000);
          if (logoRequest !== model.selected) {
            if (texture) ops.push(operation('nmcrt_AbstractTexture_deleteGlTexture', [texture]));
            texture = logo = null;
            var selected = logoRequest = model.selected;
            decodeModLogo(selected.logo, function (decoded) { if (logoRequest === selected) logo = decoded; });
          }
          var logoHeight = 0;
          if (logo) {
            var maxWidth = Math.max(1, b.infoRight - b.infoLeft - 14);
            var w = Math.min(maxWidth, logo.width), h = Math.max(1, Math.floor(logo.height * w / logo.width));
            logoHeight = h + 5;
            if (!texture) {
              texture = new nmcrt_DynamicTexture();
              var source = logo;
              ops.push(operation('nmcrt_DynamicTexture__init_0', [texture, source.width, source.height]));
              ops.push(function () {
                var dest = texture.$dynamicTextureData.data, pixels = source.pixels;
                for (var j = 0, k = 0; j < dest.length; j++, k += 4) {
                  dest[j] = pixels[k + 3] << 24 | pixels[k] << 16 | pixels[k + 1] << 8 | pixels[k + 2];
                }
              });
              ops.push(operation('nmcrt_DynamicTexture_updateDynamicTexture', [texture]));
            }
            if (!model.infoScroll && b.top + h + 6 <= b.bottom) {
              var glId;
              ops.push(function () { glId = native.nmcrt_AbstractTexture_getGlTextureId(texture); });
              ops.push(function () { return native.nleo_GlStateManager_bindTexture(glId); });
              ops.push(operation('nleo_GlStateManager_color', [1, 1, 1, 1]));
              ops.push(operation('nleo_GlStateManager_enableBlend', []));
              ops.push(operation('nmcg_Gui_drawModalRectWithCustomSizedTexture',
                [Math.floor((b.infoLeft + b.infoRight - w) / 2), b.top + 6, 0, 0, w, h, w, h]));
            } else logoHeight = 0;
          }
          var chars = Math.max(8, Math.floor((b.infoRight - b.infoLeft - 16) / 6));
          var lines = [];
          model.details().forEach(function (paragraph) {
            port.strip(paragraph).split('\n').forEach(function (line) {
              while (line.length > chars) {
                var cut = line.lastIndexOf(' ', chars);
                if (cut < 1) cut = chars;
                lines.push(line.slice(0, cut));
                line = line.slice(cut).trimStart();
              }
              lines.push(line);
            });
          });
          var limit = Math.max(0, Math.floor((b.bottom - b.top - 12 - logoHeight) / 10));
          infoCount = lines.length;
          model.infoScroll = clamp(model.infoScroll, infoCount - limit);
          lines.slice(model.infoScroll, model.infoScroll + limit).forEach(function (line, i) {
            text(line, b.infoLeft + 5, b.top + 6 + logoHeight + i * 10, 0xd7edea);
          });
          scrollbar(b.infoRight, b.top, b.bottom, model.infoScroll, limit, infoCount);
        }
        widgets[20].$visible0 = widgets[21].$visible0 = model.selected ? 1 : 0;
        var actions = model.selected && modScreenActions[model.selected.id];
        widgets[20].$enabled1 = actions && typeof actions.createConfigGui === 'function' &&
          (!actions.hasConfigGui || actions.hasConfigGui()) ? 1 : 0;
        widgets[21].$enabled1 = actions && typeof actions.disable === 'function' &&
          !/^Disabled/.test(model.selected.state) ? 1 : 0;
        for (var id = 24; id <= 26; id++) widgets[id].$enabled1 = model.sort === id - 24 ? 0 : 1;
        text('Mod List', b.titleX, 16, 0xffffff, true);
        text('Search', Math.floor((b.left + b.right) / 2), b.bottom + 5, 0xffffff, true);
        ops.push(operation('nmcg_GuiScreen_drawScreen', [screen, x, y, partialTicks]));
        ops.push(operation('nmcg_GuiTextField_drawTextBox', [search]));
        return ops;
      });
    };
    return screen;
  }

  C.openModsScreen = function (parent) {
    if (!window.ForgeJS || !screens || !parent) return false;
    screens.pending = { name: 'GuiModList', create: function () { return createModsScreen(parent); } };
    return true;
  };

  function flushScreen() {
    var want = screens.pending;
    if (!want) return;
    screens.pending = null;
    if (typeof $rt_suspending === 'function' && $rt_suspending()) {
      screens.error = 'the client was mid-resume; ask again';
      return;
    }
    var m = mc();
    if (!m) { screens.error = 'no client instance'; return; }
    try {
      var inst = want.instance || (want.create ? want.create() : new want.cls());
      var init = want.cls ? initOf(want.name) : null;
      if (init) {
        var args = [inst];
        if (init.params >= 1) args.push(m.$currentScreen || null);
        if (init.params >= 2) args.push(m.$gameSettings);
        init.fn.apply(null, args);
      }
      if (want.create && !want.initialized) nmcg_GuiScreen__init_(inst);
      /* the client's own path: closes the old screen, sizes the new one, calls initGui. The
       * original, not the wrapper: this call is deliberate and must not be turned into the
       * startup skip. */
      var display = screens.display || nmc_Minecraft_displayGuiScreen;
      display(m, inst);
      screens.opened++;
      screens.hosted = want.name;
      screens.error = null;
      if (window.console) {
        window.console.log('[forgejs] opened ' + want.name.replace(/__.*$/, '') + ' from the page');
      }
    } catch (e) {
      screens.error = 'open ' + want.name + ': ' + (e && e.message ? e.message : String(e));
      if (window.console) window.console.warn('[forgejs] ' + screens.error);
    }
  }

  /* ---------- straight to the title screen ----------
   *
   * startGame builds the title screen, then wraps it in the profile editor so a first launch
   * lands on "edit your profile". That screen's parent is the title screen it hides, so the
   * skip is not a hack around it: hand displayGuiScreen the parent instead, which is exactly
   * what the editor's own Done button does, only without the detour.
   *
   * It is done at the one moment it can be — the first display, when nothing is on screen yet —
   * so the editor is still there for anyone who opens it later (C.openScreen('profile')), and a
   * page that wants the old behaviour sets window.__forgejsSkipProfile = false.
   */
  function isEditProfile(s) {
    if (!s) return false;
    try {
      var Cls = eval('nlep_GuiScreenEditProfile');
      if (typeof Cls === 'function' && s instanceof Cls) return true;
    } catch (e) { /* fall through to the field check */ }
    return ('$usernameField' in s) && ('$dropDownOptions' in s);
  }

  /* the decision, on its own: a screen that is the profile editor is the one to skip */
  C.isProfileScreen = isEditProfile;

  function installStartupSkip() {
    if (!screens.skip) { screens.hooked = 'off'; return; }
    var verdict = C.wrap('nmc_Minecraft_displayGuiScreen', function (original) {
      screens.display = original;
      return function ($this, $guiScreenIn) {
        try {
          if ($guiScreenIn && $this && !$this.$currentScreen && isEditProfile($guiScreenIn)) {
            var parent = $guiScreenIn.$parent3;
            if (parent) {
              arguments[1] = parent;
              screens.skipped++;
            }
          }
        } catch (e) {
          fail('startup skip', e);
        }
        return original.apply(this, arguments);
      };
    });
    screens.hooked = verdict;
    if (verdict !== 'wrapped' && window.console) {
      window.console.warn('[forgejs] startup skip: ' + verdict);
    }
  }

  /* the queue is answered on the game's thread: the client's own frame entry */
  var ctmJoinWorld = null;
  var ctmJoinPlayer = null;
  var ctmJoinFrames = 0;
  var ctmJoinSince = 0;
  var ctmJoinReady = false;
  function ctmObserveJoin(game, completed, now) {
    var world = game && game.$world;
    var player = game && game.$player;
    if (!world || !player || ctmJoinScreen(game) || world !== ctmJoinWorld || player !== ctmJoinPlayer) {
      ctmJoinWorld = world;
      ctmJoinPlayer = player;
      ctmJoinFrames = 0;
      ctmJoinSince = now;
      ctmJoinReady = false;
    }
    if (world && player && completed && !ctmJoinReady && !game.$currentScreen) {
      ctmJoinFrames++;
      ctmJoinReady = ctmJoinFrames >= 30 && now - ctmJoinSince >= 3000;
    }
  }

  function installScreenQueue() {
    var verdict = C.wrap('nmcr_EntityRenderer_updateCameraAndRender', function (original) {
      return function () {
        ctmObserveJoin(mc(), false, Date.now());
        ctmResetMeshBudget();
        var out = original.apply(this, arguments);
        var busy = false;
        try { busy = typeof $rt_suspending === 'function' && $rt_suspending(); } catch (e) { busy = true; }
        if (!busy && (screens.pending || ctmState.reloadAsked || ctmState.worldAsked)) {
          try { flushScreen(); } catch (e2) { fail('screen queue', e2); }
          try { ctmFlushReload(); } catch (e3) { fail('ctm reload', e3); }
        }
        ctmState.frames = (ctmState.frames | 0) + 1;
        ctmObserveJoin(mc(), !busy, Date.now());
        if (!busy && ctmJoinReady && ctmWantsFrame()) {
          try { ctmBlitStep(); } catch (pixelsError) { fail('ctm pixels', pixelsError); }
        }
        if (!busy && ctmJoinReady) ctmRetryOneChunk();
        return out;
      };
    });
    screens.queue = verdict;
  }

  /* ---------- connected textures ----------
   *
   * The format, the mask and the re-bake are the page's (forge/ctm.js), and they are tested
   * against the format. What only the client can do is the three things below: put the pack's
   * pictures somewhere the atlas knows about, answer "which picture for this face", and hand the
   * renderer a quad that points at it.
   *
   * The pictures are under mcpatcher/ctm, outside textures/, so nothing stitches them. But the
   * client's atlas loader does not walk folders either: it walks the sprites it has been told to
   * register, and loads each one from the resource manager by its own name. So all that is needed
   * is to name them — the client reads the file, reads the image, gives it a place, gives it a
   * texture box, uploads it and files it under its name. Registering after the atlas is built
   * would get a name and no place; registering before it is built is the whole job.
   */
  var ctmState = C.ctm = {
    /* flipped by installCtm(); the page reads it to know whether the seam is live */
    installed: false,
    names: null,          /* the atlas names the page wants */
    registered: 0,        /* how many were named to the client */
    inAtlas: 0,           /* how many came back with a place and a picture */
    missing: 0,           /* how many the client could not read — the pack is not loaded */
    quads: 0,             /* quads re-pointed at a connected picture */
    pixelQuads: 0,        /* of those, the ones pointed at a picture this page wrote */
    blocks: 0,            /* blocks whose quads were asked about */
    /* the pictures as pixels in the client's own atlas: what was written, where, and
     * the state of the pass that writes them */
    pixels: null,         /* atlas name -> the box a quad is pointed at */
    pixelCount: 0,        /* how many are in it: one read, asked once per face */
    /* Which pictures the faces of this world actually ask for. A 256 atlas holds about
     * seventy of the thousand a pack set names, so the seventy that go in have to be the
     * ones in front of the player -- and the only code that knows which those are is the
     * renderer, one face at a time. */
    wanted: null, wantTotal: 0,
    blit: null,           /* the pass itself, see ctmBlitState */
    gl: undefined, pixelModule: undefined,
    atlas: 'idle',        /* idle -> waiting -> live | missing */
    error: null, hooked: null, reloadAsked: false, reloads: 0
  };

  function ctmBlocksMap() {
    var m = mc();
    return (m && m.$textureMapBlocks) || null;
  }

  function ctmLocation(name) {
    var location = new nmu_ResourceLocation();
    nmu_ResourceLocation__init_(location, $rt_str(String(name)));
    return location;
  }

  function ctmBox(sprite) {
    if (!sprite) return null;
    var box = { minU: sprite.$minU, minV: sprite.$minV, maxU: sprite.$maxU, maxV: sprite.$maxV };
    if (!(box.maxU > box.minU) || !(box.maxV > box.minV)) return null;
    return box;
  }

  /** Name every picture to the client, before it builds the atlas. */
  /**
   * Which atlas this is. The blocks atlas is the one the client keeps in its own field; the
   * same build runs for the item atlas, and a glass tile in there would be a wasted place. Before
   * the client object exists the path it was built with is all there is to go on.
   */
  function ctmIsBlocksAtlas(map) {
    var blocks = ctmBlocksMap();
    if (blocks) return blocks === map;
    try { return String(map.$basePath) === 'textures/atlas/blocks.png'; } catch (e) { return false; }
  }

  /* ---------- the pictures the client cannot find ----------
   *
   * A pack the client has not been told about is still a pack the page can read, and the page can
   * read every file the rules name. So the bytes come with the names, and the one place the client
   * goes looking for them — its resource manager — is answered from here when it asks for a file
   * this seam is holding. Everything after that point is the client's own code: it decodes the PNG,
   * stitches the sprite, gives it a place and a texture box, uploads it and files it under its name.
   */
  function ctmStream(bytes) {
    var length = bytes.length | 0;
    var buffer = $rt_createByteArray(length);
    var data = buffer.data;
    for (var i = 0; i < length; i++) data[i] = bytes[i] | 0;
    var stream = new ji_ByteArrayInputStream();
    ji_ByteArrayInputStream__init_(stream, buffer);
    return stream;
  }

  function ctmResource(location, bytes) {
    var resource = new nmcr_SimpleResource();
    nmcr_SimpleResource__init_(resource, $rt_str('potatoClient connected textures'), location,
      ctmStream(bytes), null, null);
    return resource;
  }

  /**
   * Whether the client is on its title screen right now.
   *
   * The page needs a readiness answer it cannot get wrong. "A screen is on display"
   * is not one: the client puts a screen up while it is still loading, which is how a
   * launch that answered that way registered a thousand atlas sprites into the splash
   * screen and stopped there. The title screen is a specific class, and this is the
   * same test the Mods button uses.
   */
  C.onTitleScreen = function () {
    var m = mc();
    if (!m) return false;
    try { return !!m.$currentScreen && isTitleScreen(m.$currentScreen); } catch (e) { return false; }
  };

  /**
   * Whether the client is past its own loading screen.
   *
   * The rebuild this seam asks for is the client's own refreshResources, and the loading
   * screen is running that same load to get the game up: asking for one from here while it
   * runs is a reload inside a reload, and the launch stops on the splash screen with nothing
   * drawn. The request is kept, and answered on the first frame after the client is up —
   * which is the same work, a few seconds later, with nothing above it in the stack.
   */
  function ctmCanFlush() {
    var m = mc();
    if (!m) return false;
    try { if (m.$loadingScreen) return false; } catch (e) { /* not this build */ }
    try { if (m.$loadingScreenRenderer) return false; } catch (e) { /* older spelling */ }
    return true;
  }

  /**
   * Whether a running world exists — the only place a rebuild may be asked for.
   *
   * The rebuild is the heaviest thing this seam can do, and the one time it is never
   * needed is before a world: the atlas that matters is the one built when the world
   * loads, and that build already sees the names this seam registered. So nothing is
   * rebuilt at the title screen, and a launch cannot be made to wait on this code.
   */
  /**
   * The class name of a client object, read from its own markers.
   *
   * Never by calling toString: that is a client method, and this is used on the screen
   * the client is drawing with.
   */
  function ctmClassName(value) {
    if (!value || typeof value !== 'object') return null;
    try {
      var marks = [value.$javaName, value.__teavm_class__, value.constructor && value.constructor.$meta && value.constructor.$meta.name,
        value.constructor && value.constructor.name];
      for (var i = 0; i < marks.length; i++) {
        var one = marks[i];
        if (typeof one === 'string' && one && one !== 'Object') return one;
      }
    } catch (e) { return null; }
    return null;
  }

  /**
   * Whether the screen the client has up is one it shows while it is joining.
   *
   * "A screen is up" is not "a join is running": this build keeps a screen object in
   * $currentScreen while the player is playing, so the seam read a player standing in
   * their world as a client still loading it, forever. What matters is which screen:
   * the download-terrain and progress screens mean loading, anything else does not.
   */
  function ctmJoinScreen(m) {
    var screen = null;
    try { screen = m && m.$currentScreen; } catch (e) { screen = null; }
    if (!screen) return null;
    var name = ctmClassName(screen);
    if (name && /downloadterrain|working|progress|loading|connecting|reconnect/i.test(name)) return name;
    return null;
  }

  /** a world object exists -- set the moment a join starts, long before it is playable */
  function ctmWorldUp() {
    var m = mc();
    if (!m) return false;
    try { return !!m.$world; } catch (e) { return false; }
  }

  /** a world, with no screen over it: playable, not joining, not paused */
  function ctmInGame() {
    if (!ctmWorldUp()) return false;
    return !ctmJoinScreen(mc());
  }

  /**
   * Whether asking for a texture reload right now cannot land inside the client's own
   * load. This is the freeze, and it is what this function exists for.
   *
   * Three states, and only the last two are safe:
   *
   *  - no world: the menu. A reload here is what the packs screen does, and it cannot
   *    interrupt a join.
   *  - a world and a screen over it: joining, or paused. Never.
   *  - a world with nothing over it, some time after the world appeared: playing.
   *
   * The wait is there because joining a singleplayer world does not put a GuiScreen up
   * -- it uses the client's own loading screen, which on this build is never cleared --
   * so "a world with no screen over it" is also true in the middle of a singleplayer
   * load. Time is the only signal that covers that case, and a reload asked for at 15
   * seconds is a reload asked for after the terrain.
   */
  function ctmSettle() {
    var now = (typeof Date !== 'undefined' && Date.now) ? Date.now() : 0;
    /* how long after a world appears the game may be considered settled. A knob, not a
     * constant, because a slow machine joins slowly: window.__potatoCtmSettleMs */
    var settleMs = Number(window.__potatoCtmSettleMs);
    if (!(settleMs >= 0)) settleMs = 15000;
    /* Not at the menu either. The title screen is where the client's own startup load
     * runs, and a reload asked for there is the same reload inside a load. Nothing here
     * needs a rebuild without a world: the atlas that matters is built when one loads. */
    /* the clock starts when the player is actually in the world, and resets whenever
     * they are not: a world is created before its terrain arrives, and a timer started
     * there fires in the middle of the join, which is the freeze this waits out */
    if (!ctmInGame()) {
      ctmState.worldSeenAt = 0;
      return false;
    }
    if (!ctmState.worldSeenAt) ctmState.worldSeenAt = now;
    return (now - ctmState.worldSeenAt) >= settleMs;
  }

  /**
   * The name a resource location stands for, read off its two fields.
   *
   * Not location.toString(): that is a client method, and this runs on **every** lookup
   * the client's resource manager makes — thousands of them inside one texture reload.
   * A TeaVM method called from inside another client call is a state machine starting in
   * the middle of one that is already yielding, and a launch that does it a few thousand
   * times stops on the splash screen. The fields are two strings; reading them cannot
   * suspend, and they are what toString() would have concatenated anyway.
   */
  function ctmName(location) {
    if (!location || typeof location !== 'object') return null;
    var domain = null, path = null;
    try {
      domain = $rt_ustr(location.$resourceDomain);
      path = $rt_ustr(location.$resourcePath);
    } catch (e) { return null; }
    if (!path) return null;
    return (domain || 'minecraft') + ':' + path;
  }

  /**
   * The file the client asked for, if this seam is holding it.
   *
   * The atlas does not ask for the sprite's name: it asks for the texture file behind it,
   * textures/<name>.png. Both spellings are tried, because the rules name sprites and
   * the resource manager names files, and matching only one of them serves nothing.
   */
  function ctmServe(location) {
    var files = ctmState.files;
    if (window.__potatoCtmRebuild !== true || !files || !location) return null;
    /* A settled game, and nothing else.
     *
     * The client calls this from inside its own texture build, once per location, and
     * each call turns two client strings into a name. A join runs that build while the
     * terrain is still arriving, and doing this work a few thousand times inside a call
     * the client is already yielding from is a freeze on the way into the world. So
     * during a join this answers null and the client uses its own resource; the build
     * this seam asks for once the game has settled runs it for real. */
    if (!ctmSettle()) return null;
    var requested = ctmName(location);
    if (!requested) return null;
    var bytes = ctmFileFor(requested);
    if (!bytes) return null;
    /* built once per picture and handed out again: a resource is a client object, and
     * making a thousand of them per reload is work the client does not need twice */
    var built = ctmState.resources || (ctmState.resources = {});
    if (built[requested]) return built[requested];
    var made = ctmResource(location, bytes);
    built[requested] = made;
    return made;
  }

  function ctmRegister(map) {
    var names = ctmState.names;
    if (window.__potatoCtmRebuild !== true || !names || !names.length) return;
    /* The same rule, for the same reason: registering names into the build a join runs
     * is work inside a call that is yielding, and that is the freeze on the way in. */
    if (!ctmSettle()) return;
    /* A pack set can name more pictures than this machine can stitch: the read that
     * produced a thousand of them had every pack in storage in it, and registering all
     * of them turned one texture reload into a screen that never draws. The cap is a
     * budget, not a rule of the format: it is reported, so a pack whose picture is past
     * it says so instead of silently doing nothing. */
    var LIMIT = 320;
    var named = 0;
    for (var i = 0; i < names.length && named < LIMIT; i++) {
      try {
        nmcrt_TextureMap_registerSprite(map, ctmLocation(names[i]));
        named++;
      } catch (e) {
        if (!ctmState.error) ctmState.error = 'register ' + names[i] + ': ' + (e && e.message ? e.message : e);
      }
    }
    ctmState.registered = named;
    ctmState.budget = names.length > LIMIT ? names.length - LIMIT : 0;
  }

  /** After the atlas is built: which of those names actually got a picture. */
  function ctmVerify(map) {
    var names = ctmState.names;
    if (!names || !names.length || !map || !map.$mapUploadedSprites) return;
    /* an atlas built before the game settled has none of these names in it: the build
     * that counts is the one this seam asks for */
    if (!ctmSettle()) return;
    var uploaded = map.$mapUploadedSprites;
    var size = 0;
    try { size = ju_HashMap_size(uploaded); } catch (e) { size = 0; }
    /* a whole blocks atlas holds hundreds of sprites; anything smaller is a build in progress */
    if (size < 64) return;
    var live = 0, absent = 0;
    for (var i = 0; i < names.length; i++) {
      var sprite = null;
      try { sprite = ju_HashMap_get(uploaded, $rt_str(names[i])); } catch (e) { sprite = null; }
      if (sprite && sprite !== map.$missingImage && ctmBox(sprite)) live++;
      else absent++;
    }
    /* the pictures this page wrote into the atlas are not the client's sprites: a build
     * that never heard of those names would otherwise report zero and turn the seam off,
     * which is the one thing that must not happen after the pixels are in */
    if (ctmState.pixels && Object.keys(ctmState.pixels).length) {
      ctmState.missing = absent;
      ctmState.atlas = 'live';
      if (!ctmState.inAtlas) ctmState.inAtlas = Object.keys(ctmState.pixels).length;
      return;
    }
    ctmState.inAtlas = live;
    ctmState.missing = absent;
    ctmState.atlas = live ? 'live' : 'missing';
    /* the build these names were registered into has them: a rebuild would only throw
     * away the atlas the client just made */
    if (live) ctmState.reloadAsked = false;
    /* the pictures are in the atlas, but every chunk in the world was built from the model's own
     * coordinates and is still cached that way. Loaded chunks are re-meshed where the client owns
     * that: loadRenderers, on the game's thread, once. */
    if (live && !ctmState.worldRebuilt) ctmState.worldAsked = true;
  }

  /* ---------- the pictures, as pixels in the client's own atlas ----------
   *
   * Registering a name and waiting for the atlas to be built again is the path that needs
   * a reload, and a reload is what this client does not survive: a texture build inside a
   * running world stops the game. The atlas is a GL texture, though, and a texture this
   * page can write to. So the picture goes into texels no sprite occupies, and a quad's own
   * UVs are moved onto them. The client never learns a sprite was added, so there is
   * nothing for it to rebuild, and a face pointed at those coordinates draws the picture
   * with the atlas the client already has bound.
   *
   * The seam is the same one ctmSwap uses, minus the sprite. Everything that could be
   * guessed is refused instead: no atlas size, no place; no sprite list, no write. A
   * rectangle in the wrong place is not a missing connected texture, it is some block in
   * the game drawn with the wrong picture.
   */

  var CTM_BLIT_LIMIT = 96;      /* pictures per atlas: a budget, and it is reported */
  // Uploads share the render thread with joining and drawing. Keep batches small.
  var CTM_BLIT_PER_FRAME = 4;

  /** the page's own handle on the client's GPU, for reading and writing its textures */
  function ctmGl() {
    if (ctmState.gl !== undefined) return ctmState.gl;
    var seam = null;
    try {
      seam = window.ForgeJS.require('tools/forgejs/forge/gl.js').createGl({ bridge: window.forgejsClient || null });
    } catch (e) { seam = null; }
    ctmState.gl = seam;
    return seam;
  }

  function ctmPixelModule() {
    if (ctmState.pixelModule !== undefined) return ctmState.pixelModule;
    var module = null;
    try { module = window.ForgeJS.require('tools/forgejs/forge/atlasplan.js'); } catch (e) { module = null; }
    ctmState.pixelModule = module;
    return module;
  }

  /**
   * The bytes for a picture, however the pack spelled the key.
   *
   * The rules name sprites; the resource manager names files. Both spellings are tried,
   * and a name that already ends in .png is not given a second one.
   */
  function ctmFileFor(name) {
    var files = ctmState.files;
    if (!files || !name) return null;
    var bytes = files[name];
    if (!bytes) {
      var file = /^([^:]+):textures\/(.+)\.png$/i.exec(name);
      if (file) bytes = files[file[1] + ':' + file[2]];
    }
    if (!bytes && !/\.png$/i.test(name)) bytes = files[name + '.png'];
    return (bytes && bytes.length) ? bytes : null;
  }

  /** a PNG decoded by the browser that is already running: no client code in it */
  function ctmDecode(bytes) {
    try {
      var copy = new Uint8Array(bytes.length);
      copy.set(bytes);
      var blob = new window.Blob([copy], { type: 'image/png' });
      if (typeof window.createImageBitmap === 'function') return window.createImageBitmap(blob);
      return new Promise(function (resolve, reject) {
        var url = window.URL.createObjectURL(blob);
        var image = new window.Image();
        image.onload = function () { window.URL.revokeObjectURL(url); resolve(image); };
        image.onerror = function () { window.URL.revokeObjectURL(url); reject(new Error('not a picture')); };
        image.src = url;
      });
    } catch (e) {
      return Promise.reject(e);
    }
  }

  /** the handle the client gave its blocks atlas, read as a field and never generated */
  function ctmAtlasHandle(map) {
    /* -1 is the client's own "not generated yet", and a negative handle is not a texture:
     * reading it as one sends every later lookup somewhere that does not exist */
    var names = ['glTextureId', 'field_110553_a'];
    for (var i = 0; i < names.length; i++) {
      var held = 0;
      try { held = map['$' + names[i]] | 0; } catch (e) { held = 0; }
      if (held > 0) return held;
    }
    return 0;
  }

  /** the client's own record of how large the texture it uploaded is, if it has one */
  function ctmTextureSize(wrapper, map) {
    var pairs = [['width5', 'height6'], ['width4', 'height5'], ['width', 'height']];
    for (var i = 0; i < pairs.length; i++) {
      var width = 0, height = 0;
      try { width = wrapper['$' + pairs[i][0]] | 0; } catch (e) { width = 0; }
      try { height = wrapper['$' + pairs[i][1]] | 0; } catch (e) { height = 0; }
      if (width >= 64 && height >= 64) return { width: width, height: height };
    }
    /* TextureMap on this build carries width/height as $width8 and $height11:
     * TeaVM appends a number when a name is used more than once in the class tree, and
     * the plain spelling is a field that does not exist. Read from the client's own
     * source, not guessed. */
    var byMap = [['width8', 'height11'], ['width', 'height']];
    for (var j = 0; j < byMap.length; j++) {
      var width2 = 0, height2 = 0;
      try { width2 = map['$' + byMap[j][0]] | 0; } catch (e) { width2 = 0; }
      try { height2 = map['$' + byMap[j][1]] | 0; } catch (e) { height2 = 0; }
      if (width2 >= 64 && height2 >= 64) return { width: width2, height: height2 };
    }
    return null;
  }

  /** two or three sprites the client always has, for the size when it does not record one */
  function ctmKnownSprites(map) {
    var known = ['minecraft:blocks/stone', 'minecraft:blocks/dirt', 'minecraft:blocks/glass'];
    var out = [];
    for (var i = 0; i < known.length; i++) {
      var sprite = null;
      try { sprite = nmcrt_TextureMap_getAtlasSprite(map, $rt_str(known[i])); } catch (e) { sprite = null; }
      if (sprite && sprite !== map.$missingImage) out.push(sprite);
    }
    return out;
  }

  /**
   * The atlas this page may write into, or null.
   *
   * Null is an answer, not a failure: the atlas is only writable once the client has
   * uploaded it, and the caller reports which of those it is missing.
   */
  function ctmAtlasTarget() {
    /* Every refusal names itself. "No target" on its own is a report that cannot be acted
     * on, and it is the difference between a texture handle that has not been generated and
     * a GPU object the page cannot find. */
    var map = ctmBlocksMap();
    if (!map) return { why: 'the client has no blocks atlas yet' };
    var handle = ctmAtlasHandle(map);
    if (!handle) return { why: 'the blocks atlas has no texture handle yet' };
    var seam = ctmGl();
    if (!seam) return { why: 'the page has no GL seam to write with' };
    var wrapper = null;
    try { wrapper = seam.textureOf ? seam.textureOf(handle) : null; } catch (e) { wrapper = null; }
    if (!wrapper) return { why: 'the client has no GPU object for atlas texture ' + handle };
    var raw = null;
    try { raw = wrapper.$ptr0 || wrapper.$texture || null; } catch (e) { raw = null; }
    if (!raw) return { why: 'atlas texture ' + handle + ' has no WebGL handle in it' };
    var target = { map: map, handle: handle, raw: raw, width: 0, height: 0, sprites: null, why: null };
    /* the sprite list is read once per atlas and kept: it is the list the plan needs and
     * the fallback for the size, and walking a thousand sprites twice is work the frame
     * that runs this cannot spare */
    target.sprites = ctmAtlasSprites(target);
    var size = ctmTextureSize(wrapper, map);
    if (!size && target.sprites) {
      var module = ctmPixelModule();
      var sized = module ? module.atlasSize(target.sprites) : null;
      if (sized) size = { width: sized.width, height: sized.height };
    }
    if (!size) {
      target.why = 'the atlas size could not be read (no texture size, and no sprite to measure)';
      return target;
    }
    target.width = size.width;
    target.height = size.height;
    return target;
  }

  /** the sprites the client uploaded, read out of its own map without calling it */
  function ctmAtlasSprites(target) {
    var module = ctmPixelModule();
    if (!module) return null;
    var map = target && target.map ? target.map : target;
    var uploaded = map ? map.$mapUploadedSprites : null;
    if (!uploaded) return null;
    var values = null;
    try { values = module.mapValues(uploaded); } catch (e) { values = null; }
    return values ? module.spritesIn(values, 64) : null;
  }

  /**
   * Whether this launch has turned the picture pass off.
   *
   * This is the one place in the page layer that writes into a texture the game is drawing
   * with, so it is the one thing that gets a switch a player can reach without a new build:
   *   localStorage.setItem('potato.ctmpixels', '0')  -> no writes, registration only
   *   localStorage.removeItem('potato.ctmpixels')    -> back to normal
   */
  function ctmPixelsOff() {
    try {
      if (window.localStorage && window.localStorage.getItem('potato.ctmpixels') === '0') return true;
    } catch (e) { /* a blocked storage is not a switch */ }
    return window.__potatoCtmPixels === false;
  }

  function ctmBlitState() {
    var blit = ctmState.blit;
    if (!blit) {
      blit = ctmState.blit = {
        map: null, handle: 0, width: 0, height: 0, generation: 0,
        prepared: false, done: false, uploads: [], images: null, names: null, raw: null, sprites: null,
        waiting: 0, count: 0, planned: 0, skipped: 0, budget: 0, failed: 0,
        full: false, error: null, why: null, at: 0, next: 0
      };
    }
    return blit;
  }

  /** a new atlas: what was written into the old one went with it, so nothing is claimed */
  function ctmForgetPixels(blit, target) {
    blit.map = target.map;
    blit.handle = target.handle;
    blit.width = target.width;
    blit.height = target.height;
    blit.prepared = false;
    blit.done = false;
    blit.uploads = [];
    blit.images = null;
    blit.names = null;
    blit.waiting = 0;
    blit.count = 0;
    blit.planned = 0;
    blit.skipped = 0;
    blit.budget = 0;
    blit.failed = 0;
    blit.full = false;
    blit.error = null;
    blit.why = null;
    blit.generation = (blit.generation | 0) + 1;
    ctmState.pixels = null;
    ctmState.pixelCount = 0;
    ctmState.inAtlas = 0;
    ctmState.atlas = 'writing';
  }

  function ctmDecoded(blit, generation, name, image) {
    if (blit.generation !== generation) return;
    if (image) blit.images[name] = image;
    blit.waiting = Math.max(0, (blit.waiting | 0) - 1);
    if (blit.waiting) return;
    var target = ctmAtlasTarget();
    if (!target || target.handle !== blit.handle) return;
    ctmPlacePictures(target, blit);
  }

  /**
   * The names, most asked for first.
   *
   * The atlas has room for a fraction of them, and rule order is the order the packs were
   * read in -- which is the order the launcher lists packs, not the order of anything in
   * front of the player. A stable sort, so the rule order still decides between equals.
   */
  function ctmOrderByWant(names, wanted) {
    var want = wanted || {};
    return names.slice().sort(function (a, b) {
      var wb = want[b] | 0;
      var wa = want[a] | 0;
      return wb - wa;
    });
  }

  /** one decode per picture, then a plan once they have all answered */
  function ctmPrepareBlit(target, blit) {
    var module = ctmPixelModule();
    if (!module) { blit.why = 'no atlas plan module'; blit.done = true; return; }
    var sprites = target.sprites || ctmAtlasSprites(target);
    if (!sprites) {
      /* the texels in use are what decides where a picture may go. Not knowing them is
       * not a reason to write anyway: it is the one mistake that is visible everywhere */
      blit.why = 'the client\'s sprite list could not be read, so no texel is known to be free';
      ctmState.atlas = 'unknown';
      blit.done = true;
      return;
    }
    var available = ctmOrderByWant(ctmState.names, ctmState.wanted);
    var names = available.slice(0, CTM_BLIT_LIMIT);
    blit.prepared = true;
    blit.images = {};
    blit.names = names;
    blit.waiting = names.length;
    var generation = blit.generation;
    for (var i = 0; i < names.length; i++) {
      (function (name) {
        var bytes = ctmFileFor(name);
        if (!bytes) { blit.waiting -= 1; return; }
        ctmDecode(bytes).then(function (image) {
          ctmDecoded(blit, generation, name, image);
        }, function () {
          ctmDecoded(blit, generation, name, null);
        });
      })(names[i]);
    }
    if (!blit.waiting) ctmPlacePictures(target, blit);
  }

  /** where every decoded picture goes, and what did not fit */
  function ctmPlacePictures(target, blit) {
    var module = ctmPixelModule();
    if (!module || !blit.images || !blit.names) { blit.done = true; return; }
    var pictures = [];
    for (var i = 0; i < blit.names.length; i++) {
      var image = blit.images[blit.names[i]];
      if (!image) continue;
      pictures.push({ name: blit.names[i], width: image.width | 0, height: image.height | 0 });
    }
    var sprites = target.sprites || ctmAtlasSprites(target);
    if (!sprites) { blit.why = 'the sprite list went away between the decode and the plan'; blit.done = true; return; }
    var planned = module.plan({
      width: target.width, height: target.height, sprites: sprites,
      pictures: pictures, limit: CTM_BLIT_LIMIT, pad: 1
    });
    blit.planned = planned.placements.length;
    blit.skipped = planned.skipped;
    blit.budget = planned.budget;
    blit.full = !!planned.full;
    blit.uploads = [];
    for (var k = 0; k < planned.placements.length; k++) {
      var place = planned.placements[k];
      blit.uploads.push({ place: place, image: blit.images[place.name] });
    }
    if (!blit.uploads.length) {
      blit.why = pictures.length
        ? 'no room in a ' + target.width + ' atlas for ' + planned.skipped + ' of these pictures'
        : 'none of the pictures could be decoded';
      ctmState.atlas = 'missing';
      blit.done = true;
      return;
    }
    ctmState.atlas = 'writing';
  }

  /** one texel, read back: "it uploaded" and "it has pixels in it" are different claims */
  function ctmReadTexel(gl, raw, x, y) {
    var framebuffer = null;
    var previous = null;
    try {
      framebuffer = gl.createFramebuffer();
      previous = gl.getParameter(gl.FRAMEBUFFER_BINDING);
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, raw, 0);
      var pixel = new Uint8Array(4);
      gl.readPixels(x | 0, y | 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return [pixel[0], pixel[1], pixel[2], pixel[3]];
    } catch (e) {
      return null;
    } finally {
      try { gl.bindFramebuffer(gl.FRAMEBUFFER, previous); } catch (e2) { /* nothing to put back */ }
      try { if (framebuffer) gl.deleteFramebuffer(framebuffer); } catch (e3) { /* the frame carries on */ }
    }
  }

  /**
   * Write the pictures into the atlas texture, a few per frame.
   *
   * The binding goes through the client (GlStateManager.bindTexture), and so does the
   * way back, because the client's cached handle is what every later bind compares
   * against: a cache that says one thing while the GPU holds another is how the client
   * skips a bind and draws with the wrong texture.
   */
  /**
   * A decoded picture as plain RGBA bytes.
   *
   * texSubImage2D accepts an ImageBitmap on paper, and every browser has its own opinion
   * about which overloads it takes. Four numbers and a byte array are not a question: they
   * are read off a 2D canvas once per picture -- the same canvas the sky uses to fit an
   * image -- and uploaded as width, height, format, type, pixels.
   */
  function ctmPicturePixels(image) {
    if (!image) return null;
    try { if (image.potatoPixels) return image.potatoPixels; } catch (e) { /* nothing cached */ }
    try {
      var width = image.width | 0;
      var height = image.height | 0;
      if (!width || !height) return null;
      var canvas = window.document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      var context = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
      if (!context) return null;
      context.clearRect(0, 0, width, height);
      context.drawImage(image, 0, 0);
      var read = context.getImageData(0, 0, width, height);
      if (!read || !read.data || read.data.length !== width * height * 4) return null;
      var held = { width: width, height: height, data: new Uint8Array(read.data.buffer.slice(0)) };
      try { image.potatoPixels = held; } catch (e) { /* a picture that will not hold it */ }
      return held;
    } catch (e) {
      return null;
    }
  }

  /** write one picture into the atlas, in the form the context is most likely to take */
  function ctmWritePicture(gl, at, job) {
    var held = ctmPicturePixels(job.image);
    if (held) {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, at.x, at.y, held.width, held.height,
        gl.RGBA, gl.UNSIGNED_BYTE, held.data);
      return 'bytes';
    }
    gl.texSubImage2D(gl.TEXTURE_2D, 0, at.x, at.y, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, job.image);
    return 'image';
  }

  function ctmUploadBlit(target, blit) {
    var seam = ctmGl();
    var gl = null;
    try { gl = seam ? seam.context() : null; } catch (e) { gl = null; }
    if (!gl) {
      blit.why = 'no GL context to write into';
      blit.done = true;
      return 0;
    }
    /* The binding goes through the client when the client answers, because its cached handle
     * is what every later bind compares against. When it does not answer -- a resumable
     * method called from a page callback throws instead of returning -- the binding is done
     * directly and put back the same way, which is the same GPU state either way. */
    var bind = null;
    try { bind = C.lookup ? C.lookup('nleo_GlStateManager_bindTexture') : null; } catch (e) { bind = null; }
    var previous = 0;
    try { previous = seam.boundTexture ? (seam.boundTexture() | 0) : 0; } catch (e) { previous = 0; }
    var throughClient = false;
    if (typeof bind === 'function') {
      try { bind(target.handle); throughClient = true; } catch (e) {
        blit.bindError = blit.bindError || (e && e.message ? e.message : String(e));
        throughClient = false;
      }
    }
    try { gl.bindTexture(gl.TEXTURE_2D, target.raw); } catch (e) {
      blit.why = 'binding the atlas texture: ' + (e && e.message ? e.message : e);
      blit.done = true;
      return 0;
    }
    var flipped = null;
    try { flipped = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL); } catch (e) { flipped = null; }
    /* the picture's first row is the atlas's row 0, which is the row v = 0 samples -- the
     * client does not flip its own atlas, so neither does this */
    try { gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); } catch (e) { /* no such pname */ }
    var batch = Math.min(CTM_BLIT_PER_FRAME, blit.uploads.length);
    var wrote = 0;
    for (var i = 0; i < batch; i++) {
      var job = blit.uploads.shift();
      var at = job.place;
      try {
        blit.via = ctmWritePicture(gl, at, job);
        ctmState.pixels = ctmState.pixels || {};
        if (!ctmState.pixels[at.name]) ctmState.pixelCount = (ctmState.pixelCount | 0) + 1;
        ctmState.pixels[at.name] = at.box;
        blit.count = (blit.count | 0) + 1;
        wrote += 1;
      } catch (e) {
        blit.failed = (blit.failed | 0) + 1;
        var glError = 0;
        try { glError = gl.getError ? (gl.getError() | 0) : 0; } catch (e2) { glError = 0; }
        if (!blit.error) {
          blit.error = 'texSubImage2D ' + at.name + ' at ' + at.x + ',' + at.y
            + ' for ' + at.width + 'x' + at.height + ': ' + (e && e.message ? e.message : e)
            + (glError ? ' (GL error ' + glError + ')' : '');
        }
      }
    }
    if (flipped !== null) {
      try { gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flipped); } catch (e) { /* put back failed */ }
    }
    if (!blit.uploads.length) {
      /* the picture is only in mip level 0. The whole chain is regenerated from level 0
       * once, which is the same work the client does after its own build, so a face at a
       * distance samples the picture and not whatever used to be in that corner */
      try { gl.generateMipmap(gl.TEXTURE_2D); } catch (e) { /* a texture with no mips */ }
      blit.done = true;
      blit.at = Date.now();
      ctmState.inAtlas = blit.count | 0;
      ctmState.atlas = ctmState.inAtlas ? 'live' : 'missing';
      if (ctmState.inAtlas) ctmState.reloadAsked = false;
      /* nothing written is a reason, not a silence: the first failure is what the report
       * has to say, because the alternative is another launch that cannot act on it */
      if (!ctmState.inAtlas && !blit.why) {
        blit.why = blit.error
          ? (blit.failed | 0) + ' of ' + (blit.planned | 0) + ' writes failed: ' + blit.error
          : 'the plan placed nothing to write';
      }
      var first = Object.keys(ctmState.pixels || {})[0];
      if (first) {
        var box = ctmState.pixels[first];
        var texel = ctmReadTexel(gl, target.raw,
          Math.round(box.minU * target.width) + 1, Math.round(box.minV * target.height) + 1);
        blit.readback = texel;
        if (texel && !(texel[0] || texel[1] || texel[2] || texel[3])) {
          blit.why = 'the picture was written and the texel came back empty';
        }
      }
    }
    /* the way back, in the same idiom as the way in */
    if (throughClient) {
      try { bind(previous || target.handle); } catch (e) { /* the frame carries on */ }
    } else {
      try {
        var back = (previous && seam.textureOf) ? seam.textureOf(previous) : null;
        var backRaw = back ? (back.$ptr0 || back.$texture || null) : null;
        gl.bindTexture(gl.TEXTURE_2D, backRaw || target.raw);
      } catch (e) { /* the frame carries on */ }
    }
    if (gl.getError) { try { gl.getError(); } catch (e) { /* clearing is best effort */ } }
    return wrote;
  }

  /**
   * One step of the picture pass, from the client's own frame.
   *
   * Nothing here starts client work: the decode is the browser's, the write is a plain
   * texSubImage2D, and the two calls into the client are bindTexture, which is what the
   * sky does every frame. A step that has nothing to do answers 0 and is not asked again
   * until the next atlas.
   */
  function ctmBlitStep() {
    var blit = ctmBlitState();
    blit.steps = (blit.steps | 0) + 1;
    /* Every way out of here leaves a sentence behind. A pass that quietly does nothing is
     * indistinguishable from a pass that was never asked for, and that ambiguity has
     * already cost this feature a launch. */
    if (!ctmState.names || !ctmState.names.length) { blit.why = 'no pictures named yet'; return 0; }
    if (ctmPixelsOff()) {
      blit.done = true;
      blit.why = 'the picture pass is off (potato.ctmpixels=0)';
      return 0;
    }
    /* As soon as a world is up, and not one second later. A face is baked into its chunk's
     * own buffer when that chunk is meshed, so a picture written after the mesh is a picture
     * that cannot appear until the chunk is meshed again. The join is the window: the atlas
     * exists (the client built it on the way in) and most chunks have not been meshed yet.
     * The 15 second settle is about touching the client -- registering names, serving files
     * -- and none of that happens here. */
    if (!ctmWorldUp()) {
      blit.why = 'no world yet';
      return 0;
    }
    var now = Date.now();
    if (!blit.firstSeen) blit.firstSeen = now;
    if (blit.next && now < blit.next) return 0;
    /* the identity of the atlas, not just whether this pass finished: a client that
     * builds a new atlas for its own reasons has thrown the pixels away with the old one,
     * and that is the one case where a finished pass starts again */
    var map = ctmBlocksMap();
    if (blit.done && blit.map && blit.map === map) return 0;
    /* The same atlas as the last frame reads the same sprites: walking a thousand of them
     * once per frame is the kind of cost that turns a join into a long one. */
    var target = null;
    if (map && blit.map === map && blit.handle === ctmAtlasHandle(map)
        && blit.width && blit.height && blit.sprites && blit.raw) {
      target = {
        map: map, handle: blit.handle, raw: blit.raw,
        width: blit.width, height: blit.height, sprites: blit.sprites, why: null
      };
    } else {
      target = ctmAtlasTarget();
      if (target && target.width) { blit.raw = target.raw; blit.sprites = target.sprites; }
    }
    if (!target || !target.width) {
      blit.why = (target && target.why) || 'no atlas to write into yet';
      blit.next = now + 1000;
      return 0;
    }
    /* A 256 atlas holds about seventy of these pictures and the pack set names a thousand,
     * so the plan is not "the first seventy": it is the seventy the faces ask for. Asking
     * starts with the first chunk mesh, which is a second or two into the join -- long
     * before the last chunk of the view is meshed, and the only moment when the answer can
     * still change what is drawn. After twenty seconds the world has been meshed with or
     * without asks, and the plan goes ahead on rule order. */
    var asked = ctmState.wantTotal | 0;
    var waited = (now - (blit.firstSeen | 0)) | 0;
    if (!blit.prepared && !asked && waited < 20000) {
      blit.why = 'waiting for a face to select its first CTM tile (' + Math.round(waited / 1000) + ' s)';
      return 0;
    }
    blit.why = null;
    if (blit.map !== target.map || blit.handle !== target.handle
        || blit.width !== target.width || blit.height !== target.height) {
      ctmForgetPixels(blit, target);
    }
    if (blit.done) return 0;
    if (!blit.prepared) { ctmPrepareBlit(target, blit); return 0; }
    if (blit.waiting) { blit.why = 'decoding the pictures'; return 0; }
    return ctmUploadBlit(target, blit);
  }

  /** whether the picture pass has anything left to do for the atlas on screen */
  function ctmWantsFrame() {
    if (!ctmState.names || !ctmState.names.length) return false;
    var blit = ctmState.blit;
    if (!blit) return true;
    if (!blit.done) return true;
    var map = ctmBlocksMap();
    if (!map) return false;
    return blit.map !== map;
  }

  /* ---------- the neighbour test and the re-bake ---------- */

  function ctmFace(face) {
    try {
      if (face === nmu_EnumFacing_UP) return 'up';
      if (face === nmu_EnumFacing_DOWN) return 'down';
      if (face === nmu_EnumFacing_NORTH) return 'north';
      if (face === nmu_EnumFacing_SOUTH) return 'south';
      if (face === nmu_EnumFacing_EAST) return 'east';
      if (face === nmu_EnumFacing_WEST) return 'west';
    } catch (e) { /* an enum that is not initialised yet */ }
    return null;
  }

  /** The same question the format means by connect=block: is that neighbour the same block. */
  function ctmSame(access, pos, blockId) {
    return function (dx, dy, dz) {
      if (!access || !pos) return false;
      var at = new nmum_BlockPos();
      nmum_BlockPos__init_1(at, (pos.$x0 | 0) + dx, (pos.$y0 | 0) + dy, (pos.$z0 | 0) + dz);
      var state = access.$getBlockState(at);
      if (!state || !state.$block) return false;
      var other = null;
      try { other = nmb_Block_getIdFromBlock(state.$block) | 0; } catch (e) { return false; }
      return other === (blockId | 0);
    };
  }

  /** One face asked for this picture. Counted, so the few texels go to what is in front. */
  function ctmWant(name) {
    var want = ctmState.wanted || (ctmState.wanted = {});
    want[name] = (want[name] | 0) + 1;
    ctmState.wantTotal = (ctmState.wantTotal | 0) + 1;
  }

  /** Which picture for this face, with these neighbours. The page owns the rules. */
  var ctmBlockCandidates = new WeakMap();

  function ctmResolve(blockId, texture, face, same, name, meta) {
    var resolve = window.__potatoCtmResolve;
    if (typeof resolve !== 'function') return null;
    try { return resolve(blockId, texture, face, same, name, meta); }
    catch (e) {
      if (!ctmState.error) ctmState.error = 'resolve: ' + (e && e.message ? e.message : e);
      return null;
    }
  }

  /**
   * Move a quad's texture coordinates from its own picture to another in the same atlas, on a copy.
   * A BakedQuad is shared by every block that uses that model: editing it in place would move the
   * texture of every glass block in the world at once.
   */
  /* VertexFormat.BLOCK, in floats: position 3, colour 1, texture 2, normal 1 — seven per vertex,
   * so the texture pair sits at 4 and every step is 7. */
  var CTM_STRIDE = 7;
  var CTM_UV = 4;

  function ctmVertexData(quad) {
    var data = quad.$vertexData;
    if (!data) return null;
    if (data.data && data.data.buffer) return data.data;         /* the port's int[] object */
    if (data.buffer && typeof data.length === 'number') return data; /* a plain typed array */
    return null;
  }

  function ctmMove(quad, from, to) {
    var original = ctmVertexData(quad);
    if (!original) return null;
    var fromWidth = from.maxU - from.minU;
    var fromHeight = from.maxV - from.minV;
    if (!(fromWidth > 0) || !(fromHeight > 0)) return null;
    /* the coordinates are read and written through the copy, so the model's own quad keeps the
     * texture every other block on that model is using */
    var moved = new Int32Array(original);
    var floats = null;
    try { floats = new Float32Array(moved.buffer, 0, moved.length); } catch (e) { return null; }

    var toWidth = to.maxU - to.minU;
    var toHeight = to.maxV - to.minV;
    var count = 0;
    for (var at = CTM_UV; at + 1 < floats.length; at += CTM_STRIDE) {
      var u = (floats[at] - from.minU) / fromWidth;
      var v = (floats[at + 1] - from.minV) / fromHeight;
      floats[at] = to.minU + u * toWidth;
      floats[at + 1] = to.minV + v * toHeight;
      count++;
    }
    if (!count) return null;

    var copyData = Object.create(Object.getPrototypeOf(quad.$vertexData));
    Object.keys(quad.$vertexData).forEach(function (key) { copyData[key] = quad.$vertexData[key]; });
    copyData.data = moved;
    var copy = Object.create(Object.getPrototypeOf(quad));
    Object.keys(quad).forEach(function (key) { copy[key] = quad[key]; });
    copy.$vertexData = quad.$vertexData.data ? copyData : moved;
    return copy;
  }

  /**
   * A list the renderer can read when the quads changed: it only ever asks for its size and its
   * index, so a plain array behind those two answers is a list as far as it is concerned.
   */
  function ctmList(items) {
    return {
      $size: function () { return items.length; },
      $get2: function (i) { return items[i]; },
      $isEmpty: function () { return items.length === 0; }
    };
  }

  /** The quads for one block, with the faces the pack has a picture for pointed at it. */
  C.ctmPictureTrace = function () {
    return {
      wanted: Object.assign({}, ctmState.wanted),
      written: Object.keys(ctmState.pixels || {})
    };
  };

  var ctmTrace = Object.create(null);
  function ctmCount(stage) {
    ctmTrace[stage] = (ctmTrace[stage] || 0) + 1;
  }

  // Never let the optional seam monopolize a chunk-meshing burst. Exhausted
  // batches keep vanilla quads until a later normal mesh, never force a rebuild.
  var ctmMeshLeft = 0;
  var ctmMeshMillis = 0;
  function ctmMeshNow() {
    return window.performance && typeof window.performance.now === 'function'
      ? window.performance.now() : Date.now();
  }
  function ctmResetMeshBudget() {
    ctmMeshLeft = 128;
    ctmMeshMillis = 0;
  }
  function ctmSpendMesh(started) {
    if (!ctmMeshLeft) { ctmCount('mesh count cap'); return false; }
    if (ctmMeshMillis + ctmMeshNow() - started >= 2) {
      ctmCount('mesh time cap');
      return false;
    }
    ctmMeshLeft--;
    return true;
  }

  var ctmMeshingChunk = null;
  var ctmWaitingChunks = new Map();
  var ctmBudgetRetries = new WeakMap();
  function ctmSameSection(chunk, saved) {
    var pos = chunk.$position19;
    return pos && chunk.$world9 === saved.world
      && pos.$x0 === saved.x && pos.$y0 === saved.y && pos.$z0 === saved.z;
  }
  function ctmRememberChunk(budget) {
    var chunk = ctmMeshingChunk;
    var pos = chunk && chunk.$position19;
    if (!pos || ctmWaitingChunks.has(chunk) || ctmWaitingChunks.size >= 64) return;
    if (!budget && ctmState.blit && ctmState.blit.done) return;
    var past = budget && ctmBudgetRetries.get(chunk);
    if (past && ctmSameSection(chunk, past) && past.tries >= 2) {
      ctmCount('chunk sections at retry limit');
      return;
    }
    ctmWaitingChunks.set(chunk, { x: pos.$x0, y: pos.$y0, z: pos.$z0, world: chunk.$world9,
      budget: !!budget, tries: past && ctmSameSection(chunk, past) ? past.tries : 0 });
    ctmCount(budget ? 'chunk sections waiting for mesh budget' : 'chunk sections waiting for tiles');
  }
  function ctmRetryOneChunk() {
    if (!ctmWaitingChunks.size || !ctmState.blit || !ctmState.blit.done) return;
    if (!ctmState.pixelCount || window.__potatoCtm === false) { ctmWaitingChunks.clear(); return; }
    var game = mc();
    if (!game || !game.$world || ctmJoinScreen(game)) return;
    var entry = ctmWaitingChunks.entries().next().value;
    var chunk = entry[0], saved = entry[1];
    if (saved.budget && ctmState.frames % 4 !== 0) return;
    ctmWaitingChunks.delete(chunk);
    if (saved.world === game.$world && ctmSameSection(chunk, saved)) {
      if (saved.budget) { saved.tries++; ctmBudgetRetries.set(chunk, saved); }
      // This client method only sets dirty flags. Its normal scheduler does the mesh.
      nmcrc_RenderChunk_setNeedsUpdate(chunk, 0);
      ctmCount(saved.budget ? 'chunk sections queued after budget skip' : 'chunk sections queued after upload');
    }
  }

  function ctmSwap(state, pos, access, list) {
    if (!ctmJoinReady || !ctmState.names || !ctmState.names.length || window.__potatoCtm === false) return null;
    if (!list || !state || !pos) { ctmCount('missing inputs'); return null; }
    /* Not gated on the pictures being in yet. The faces are baked into a chunk's own
     * buffer the moment they are meshed, so the ask has to be recorded on the way past even
     * when there is nothing to answer it with -- that list of asks is what decides which
     * pictures are worth the atlas's few free texels. */
    var live = (ctmState.inAtlas | 0) > 0;
    var block = state.$block;
    if (!block) { ctmCount('missing block'); return null; }
    var identity = ctmBlockCandidates.get(block);
    if (!identity) {
      var id, blockName = null;
      try { id = nmb_Block_getIdFromBlock(block) | 0; }
      catch (e) { ctmCount('block ID error'); return null; }
      try {
        var key = nmur_RegistryNamespacedDefaultedByKey_getNameForObject(nmb_Block_REGISTRY, block);
        if (key) blockName = $rt_ustr(nmu_ResourceLocation_toString(key));
      } catch (e) { /* numeric and sprite matches still work */ }
      var mayMatch = window.__potatoCtmMayMatchBlock;
      identity = { id: id, name: blockName,
        candidate: typeof mayMatch !== 'function' || mayMatch(blockName, id) };
      ctmBlockCandidates.set(block, identity);
    }
    if (!identity.candidate) { ctmCount('block excluded before mesh budget'); return null; }
    var started = ctmMeshNow();
    if (!ctmSpendMesh(started)) { ctmCount('mesh budget skipped candidate list'); ctmRememberChunk(true); return null; }
    try { return ctmSwapCandidate(state, pos, access, list, identity, live, started); }
    finally { ctmMeshMillis += ctmMeshNow() - started; }
  }

  function ctmSwapCandidate(state, pos, access, list, identity, live, started) {
    var blockId = identity.id;
    var name = identity.name;
    var size = 0;
    try { size = list.$size() | 0; } catch (e) { ctmCount('list size error'); return null; }
    if (!size) { ctmCount('empty list'); return null; }
    var map = ctmBlocksMap();
    if (!map) { ctmCount('atlas unavailable'); return null; }
    if (name == null) ctmCount('block name missing');
    var meta = null;
    try { meta = state.$block.$getMetaFromState(state); } catch (e) { ctmCount('metadata error'); }
    ctmCount('usable lists');
    var items = null;
    for (var i = 0; i < size; i++) {
      if (i && !ctmSpendMesh(started)) { ctmCount('mesh budget cut list short'); ctmRememberChunk(true); break; }
      var quad = list.$get2(i);
      if (!quad || !quad.$sprite) { ctmCount('no sprite'); continue; }
      var face = ctmFace(quad.$face);
      if (!face) { ctmCount('unknown face'); continue; }
      var texture = null;
      try { texture = $rt_ustr(quad.$sprite.$iconName); } catch (e) { texture = null; }
      if (texture == null) ctmCount('sprite name missing');
      var chosen = ctmResolve(blockId, texture, face, ctmSame(access, pos, blockId), name, meta);
      if (!chosen || !chosen.tile) { ctmCount('no tile selected'); continue; }
      ctmWant(chosen.tile);
      if (!live) { ctmCount('atlas not live'); ctmRememberChunk(); continue; }
      var from = ctmBox(quad.$sprite);
      if (!from) { ctmCount('source UV missing'); continue; }
      /* a picture this page wrote into the atlas needs no sprite: the UVs are already in
       * the texture the quad is drawn with, so only the numbers move */
      var written = ctmState.pixels ? ctmState.pixels[chosen.tile] : null;
      if (written) {
        var pointed = ctmMove(quad, from, written);
        if (!pointed) { ctmCount('pixel remap failed'); continue; }
        if (!items) {
          items = new Array(size);
          for (var k0 = 0; k0 < size; k0++) items[k0] = list.$get2(k0);
        }
        items[i] = pointed;
        ctmState.quads++;
        ctmState.pixelQuads++;
        ctmCount('pixel remapped');
        continue;
      }
      var sprite = null;
      try { sprite = nmcrt_TextureMap_getAtlasSprite(map, $rt_str(chosen.tile)); } catch (e) { sprite = null; }
      if (!sprite || sprite === map.$missingImage) { ctmCount('tile absent from atlas'); continue; }
      var to = ctmBox(sprite);
      if (!to) { ctmCount('target UV missing'); continue; }
      var swapped = ctmMove(quad, from, to);
      if (!swapped) { ctmCount('sprite remap failed'); continue; }
      swapped.$sprite = sprite;
      if (!items) {
        items = new Array(size);
        for (var k = 0; k < size; k++) items[k] = list.$get2(k);
      }
      items[i] = swapped;
      ctmCount('sprite remapped');
      ctmState.quads++;
    }
    ctmState.blocks++;
    return items ? ctmList(items) : null;
  }

  /* ---------- what the page hands over ---------- */

  /**
   * The atlas names the pack's rules want, e.g. minecraft:mcpatcher/ctm/glass/5.png.
   *
   * Nothing is stitched here: they are named, and the next atlas build picks them up. The page
   * asks for that build with ctmRequestReload.
   */
  C.ctmFeed = function (names, files) {
    if (!Array.isArray(names)) return false;
    ctmState.names = names.slice();
    ctmState.files = files || null;
    /* new rules are new pictures: nothing already written is claimed for them */
    ctmState.blit = null;
    ctmState.pixels = null;
    ctmState.pixelCount = 0;
    ctmState.pixelQuads = 0;
    ctmState.wanted = null;
    ctmState.wantTotal = 0;
    ctmState.blocks = 0;
    ctmTrace = Object.create(null);
    ctmBlockCandidates = new WeakMap();
    ctmWaitingChunks.clear();
    ctmBudgetRetries = new WeakMap();
    ctmState.atlas = 'waiting';
    ctmState.inAtlas = 0;
    ctmState.missing = 0;
    ctmState.registered = 0;
    ctmState.frames = 0;
    return true;
  };

  /**
   * Ask for the atlas to be rebuilt, on the game's thread.
   *
   * A rebuild is a resumable client method, so it is flagged here and run at the end of the next
   * frame from the same place the screen queue is answered, never called from a callback.
   */
  /**
   * Ask the client to rebuild its block atlas -- off by default, and that is the point.
   *
   * Everything else this seam does happens *inside* a build the client already runs:
   * it hands over a picture, registers a name, counts what made it. Asking for a build
   * is the one thing that starts something of its own, and on this client it stops the
   * game: a texture reload is not something a running world survives here.
   *
   * The price is that the pictures have to wait for a build that happens for the
   * client's own reasons -- the next pack change, or the client's own texture reload
   * key. Paying it is the difference between connected textures that appear late and a
   * game that does not appear at all. window.__potatoCtmRebuild = true asks anyway.
   */
  C.ctmRequestReload = function () {
    if (window.__potatoCtmRebuild === true) {
      ctmState.reloadAsked = true;
      return true;
    }
    ctmState.reloadDeferred = (ctmState.reloadDeferred | 0) + 1;
    return false;
  };

  function ctmFlushReload() {
    var m = mc();
    /* asked for only when the launch says so, and only once the game has settled: a
     * texture reload in a running world is the freeze */
    if (window.__potatoCtmRebuild !== true) { ctmState.reloadAsked = false; ctmState.worldAsked = false; return; }
    if (!ctmSettle()) return;
    if (ctmState.reloadAsked) {
      ctmState.reloadAsked = false;
      if (!m) { ctmState.error = 'no client instance to reload textures for'; return; }
      /* one rebuild per atlas this seam needs, and never a second one for the same
       * names: a rebuild loop is a game that never draws a frame */
      if ((ctmState.reloads | 0) >= 3) { ctmState.error = 'the atlas was rebuilt three times; not again'; return; }
      try {
        nmc_Minecraft_refreshResources(m);
        ctmState.reloads = (ctmState.reloads | 0) + 1;
      } catch (e) {
        ctmState.error = 'reload: ' + (e && e.message ? e.message : e);
      }
      return;
    }
    if (ctmState.worldAsked) {
      ctmState.worldAsked = false;
      ctmState.worldRebuilt = (ctmState.worldRebuilt | 0) + 1;
      if (!m || !m.$renderGlobal || !m.$world) return;
      try {
        nmcr_RenderGlobal_loadRenderers(m.$renderGlobal);
      } catch (e) {
        ctmState.error = 'world: ' + (e && e.message ? e.message : e);
      }
    }
  }

  C.ctmSummary = function () {
    return {
      named: ctmState.names ? ctmState.names.length : 0,
      held: ctmState.files ? Object.keys(ctmState.files).length : 0,
      registered: ctmState.registered, inAtlas: ctmState.inAtlas,
      budget: ctmState.budget | 0, missing: ctmState.missing, atlas: ctmState.atlas,
      quads: ctmState.quads, blocks: ctmState.blocks,
      reloads: ctmState.reloads, worldRebuilt: ctmState.worldRebuilt | 0,
      reloadAsked: !!ctmState.reloadAsked, worldAsked: !!ctmState.worldAsked,
      reloadDeferred: ctmState.reloadDeferred | 0,
      /* the pictures written into the atlas, and where that pass has got to */
      pixels: ctmState.pixels ? Object.keys(ctmState.pixels).length : 0,
      pixelQuads: ctmState.pixelQuads | 0,
      pixelPlan: (function () {
        var blit = ctmState.blit;
        if (!blit) return null;
        return {
          handle: blit.handle | 0, width: blit.width | 0, height: blit.height | 0,
          written: blit.count | 0, planned: blit.planned | 0,
          skipped: blit.skipped | 0, budget: blit.budget | 0, failed: blit.failed | 0,
          done: !!blit.done, full: !!blit.full,
          readback: blit.readback || null,
          via: blit.via || null,
          bindThroughClient: blit.bindError ? false : true,
          bindError: blit.bindError || null,
          why: blit.why || null, error: blit.error
        };
      })(),
      rebuildAllowed: window.__potatoCtmRebuild === true,
      pixelsOff: ctmPixelsOff(),
      frames: ctmState.frames | 0,
      frameHook: screens.queue || null,
      /* what the faces of this world ask for: the numbers that say whether the seam is
       * being reached at all, separately from whether anything was written */
      wanted: ctmState.wanted ? Object.keys(ctmState.wanted).length : 0,
      wantTotal: ctmState.wantTotal | 0,
      asked: ctmState.blocks | 0,
      trace: Object.assign({}, ctmTrace),
      chunksWaitingForTiles: ctmWaitingChunks.size,
      joinGate: { ready: ctmJoinReady, completedFrames: ctmJoinFrames },
      pixelState: (function () {
        var asked = (ctmState.blocks | 0) + ' block(s) asked, ' + (ctmState.wantTotal | 0)
          + ' face(s) wanted a picture';
        if (ctmPixelsOff()) return 'off (potato.ctmpixels=0)';
        if (!ctmState.names || !ctmState.names.length) return 'no pictures named yet';
        var blit = ctmState.blit;
        if (blit && blit.count) {
          return blit.count + ' written into the client\'s atlas; '
            + (ctmState.pixelQuads ? ctmState.pixelQuads + ' face(s) pointed at them; ' : 'no face pointed yet; ')
            + asked;
        }
        /* before any remembered reason: a sentence from an earlier frame is not a report
         * of this one, and a stale one is how a pass that is now fine still reads broken */
        if (!ctmWorldUp()) return 'no world yet';
        if (blit && blit.why) return blit.why + '; ' + asked;
        if (blit && !blit.done) return 'writing ' + (blit.count | 0) + ' of ' + (blit.planned | 0) + '; ' + asked;
        if (blit && blit.done) return 'finished with nothing written; ' + asked;
        return (ctmState.frames ? 'ready, and no step has run yet' : 'no frame has reached it yet') + '; ' + asked;
      })(),
      ready: ctmCanFlush(), inGame: ctmInGame(),
      /* the world itself, without the screen on top: they are two different facts and
       * one of them is not usable on every build */
      world: (function () {
        try { var m2 = mc(); return !!(m2 && m2.$world); } catch (e) { return false; }
      })(),
      screen: (function () {
        try {
          var m3 = mc();
          if (!m3 || !m3.$currentScreen) return null;
          return ctmClassName(m3.$currentScreen) || 'unnamed screen';
        } catch (e) { return null; }
      })(),
      joining: (function () { try { return ctmJoinScreen(mc()) || null; } catch (e) { return null; } })(),
      hooked: ctmState.hooked || null,
      installed: !!ctmState.installed,
      error: ctmState.error
    };
  };

  /** One step of the picture pass, so a test can drive it without waiting for frames. */
  C.ctmPixels = function () { return ctmBlitStep(); };

  /**
   * Whether the pictures are in the atlas right now.
   *
   * Asked once per face, so it is one integer and no map: the scan's own answer is a
   * snapshot from before the write, and a face that waits for that snapshot is a face that
   * never turns, however many pixels are in the texture behind it.
   */
  C.ctmLive = function () { return (ctmState.pixelCount | 0) > 0; };

  /**
   * A face asked for this picture.
   *
   * The renderer is the only thing that knows which pictures a world uses, and it says so
   * one face at a time through the seam. This is that count, reachable on its own, so a test
   * can stand in for the renderer without building a world.
   */
  C.ctmAsk = function (name) {
    ctmWant(String(name));
    return ctmState.wantTotal | 0;
  };

  /** The box one written picture is addressed by, or null when it was not written. */
  C.ctmPixelBox = function (name) {
    return (ctmState.pixels && ctmState.pixels[name]) || null;
  };

  /** Everything the picture pass knows, for the panel and the report. */
  C.ctmPixelSummary = function () { return C.ctmSummary().pixelPlan; };

  /** The mover, exposed so a test can check the arithmetic without an atlas. */
  C.ctmMoveQuad = function (quad, from, to) { return ctmMove(quad, from, to); };

  /** Put one picture in front of the client and say whether it can read it at all. */
  /** Whether the seam may touch the client at all (past its loading screen). */
  C.ctmCanFlush = ctmCanFlush;

  /** Whether a rebuild may be asked for now (a running world). */
  C.ctmInGame = ctmInGame;

  /** The name a location stands for — field reads only, no client call. */
  C.ctmNameOf = ctmName;

  /** What this seam would hand the client for a location, or null. */
  C.ctmServeLocation = function (location) {
    var served = ctmServe(location);
    return served ? { served: true, name: ctmName(location) } : { served: false, name: ctmName(location) };
  };

  /** Run the queue the frame hook runs, for a caller that has no frame. */
  C.ctmFlush = function () { ctmFlushReload(); return C.ctmSummary(); };

  C.ctmProbe = function (name) {
    var map = ctmBlocksMap();
    if (!map) return { ok: false, why: 'no blocks atlas' };
    var sprite = null;
    try { sprite = nmcrt_TextureMap_getAtlasSprite(map, $rt_str(String(name))); } catch (e) { sprite = null; }
    var box = ctmBox(sprite);
    return { ok: !!(box && sprite !== map.$missingImage), box: box, named: String(name) };
  };

  /* ---------- the hooks ---------- */

  var ctmMounted = null;
  C.ctmMountedPacks = function () { return ctmMounted; };

  // Capture handles during the real reload, including the first boot reload.
  // This wrapper only reads fields; no file I/O runs on the reload thread.
  C.wrap('nmcr_SimpleReloadableResourceManager_reloadResources', function (original) {
    return function (manager, list) {
      var result = original.apply(this, arguments);
      try { if (!$rt_suspending() && list && list.$array1 && list.$array1.data) {
        var mounted = [];
        // The resource manager searches the most recently added pack first.
        for (var i = list.$size0 - 1; i >= 0; i--) {
          var pack = list.$array1.data[i];
          if (pack && pack.$prefix && pack.$resourcePackFile) {
            mounted.push({ name: $rt_ustr(pack.$displayName || pack.$resourcePackFile), handle: pack });
          }
        }
        ctmMounted = mounted;
      } } catch (e) { /* observation must not break the client reload */ }
      return result;
    };
  });

  // Each VFS operation gets its own resumable TeaVM thread. Do not invoke these
  // methods from a render wrapper or chain two resumable calls in one runner.
  var worldBackupButtons = new WeakMap(), worldRestoreButtons = new WeakMap(), worldBackups = new Set();
  // The native Edit World screen has a free row between Export and Save.
  if (typeof nmcg_GuiWorldEdit === 'function') {
    var editWorld = nmcg_GuiWorldEdit.prototype;
    var originalWorldEditInit = editWorld.$initGui;
    var originalWorldEditAction = editWorld.$actionPerformed;
    if (typeof originalWorldEditInit === 'function' && typeof originalWorldEditAction === 'function') {
      editWorld.$initGui = function () {
        var screen = this, result = originalWorldEditInit.apply(screen, arguments);
        if (!$rt_suspending() && screen.$worldId) {
          var folder = $rt_ustr(screen.$worldId), list = screen.$buttonList;
          var left = (screen.$width7 / 2 | 0) - 100, y = (screen.$height10 / 4 | 0) + 84;
          function add(id, x, label, buttons, enabled) {
            var button = new nmcg_GuiButton();
            return ctmFilesystemCall(function () {
              return nmcg_GuiButton__init_(button, id, x, y, 98, 20, $rt_str(label));
            }).then(function () {
              if (mc()?.$currentScreen !== screen || screen.$buttonList !== list) return;
              buttons.set(screen, button);
              button.$enabled1 = enabled() ? 1 : 0;
              return ctmFilesystemCall(function () { return nmcg_GuiScreen_addButton(screen, button); });
            });
          }
          add(19341, left, 'Forge Backup', worldBackupButtons, function () { return !worldBackups.has(folder); })
            .then(function () { return add(19342, left + 102, 'Restore Backup', worldRestoreButtons, function () { return !restoringForgeWorld; }); })
            .catch(function (error) { console.warn('[forgejs] backup menu:', error); });
        }
        return result;
      };
      editWorld.$actionPerformed = function (button) {
        if (!$rt_resuming() && button === worldBackupButtons.get(this)) {
          if (!button.$enabled1) return;
          var folder = $rt_ustr(this.$worldId);
          if (worldBackups.has(folder)) return;
          button.$enabled1 = 0;
          C.backupForgeWorld(folder).then(function (archive) {
            window.alert('World backup saved to ' + archive);
          }, function (error) {
            window.alert('World backup failed: ' + error.message);
          }).finally(function () {
            button.$enabled1 = 1;
            var current = mc()?.$currentScreen;
            if (current?.$worldId && $rt_ustr(current.$worldId) === folder) {
              var currentButton = worldBackupButtons.get(current);
              if (currentButton) currentButton.$enabled1 = 1;
            }
          });
          return;
        }
        if (!$rt_resuming() && button === worldRestoreButtons.get(this)) {
          if (!button.$enabled1 || restoringForgeWorld) return;
          var archive = window.prompt('Backup ZIP filename in the saves folder');
          if (!archive) return;
          var target = window.prompt('New world folder name (existing worlds will not be overwritten)', $rt_ustr(this.$worldId) + ' restored');
          if (!target) return;
          button.$enabled1 = 0;
          C.restoreForgeWorld(archive, target).then(function (restored) {
            window.alert('World restored as ' + restored + '. Reopen Singleplayer to select it.');
          }, function (error) {
            window.alert('World restore failed: ' + error.message);
          }).finally(function () {
            button.$enabled1 = 1;
            var current = worldRestoreButtons.get(mc()?.$currentScreen);
            if (current) current.$enabled1 = 1;
          });
          return;
        }
        return originalWorldEditAction.apply(this, arguments);
      };
    }
  }

  function ctmFilesystemCall(fn) {
    return new Promise(function (resolve, reject) {
      setTimeout(function () {
        try {
          $rt_startThread(fn, function (value) {
            if (value instanceof Error) reject(value);
            else resolve(value);
          });
        } catch (e) { reject(e); }
      }, 0);
    });
  }
  // Read and write the same VFS used by Singleplayer's save picker. Never
  // snapshot live chunks while the integrated server can still write them.
  C.backupForgeWorld = function (folder) {
    var game = mc(), root = game && game.$saveLoader && game.$saveLoader.$savesDirectory;
    function idle() {
      return game && !game.$world && typeof nles_SingleplayerServerController_statusState === 'number' &&
        (nles_SingleplayerServerController_statusState === 0 || nles_SingleplayerServerController_statusState === -2);
    }
    if (!root || !root.$path0 || !idle() || !window.ForgeJS) return Promise.reject(new Error('Back up a stopped singleplayer world'));
    if (typeof folder !== 'string' || !folder || /[\\/:\x00-\x1f]/.test(folder) || folder === '.' || folder === '..') {
      return Promise.reject(new Error('Invalid world folder name'));
    }
    if (worldBackups.has(folder)) return Promise.reject(new Error('A backup for this world is already running'));
    var base = $rt_ustr(root.$path0), size = 0, listings = new Map();
    function file(path) {
      var item = new nleiv_VFile2();
      var parts = $rt_createArrayFromData(jl_Object, [root, $rt_str(path.slice(base.length + 1))]);
      return ctmFilesystemCall(function () { return nleiv_VFile2__init_(item, parts); }).then(function () {
        item.$myFilesystem = root.$myFilesystem;
        item.$myFilesystemProvider = root.$myFilesystemProvider;
        return item;
      });
    }
    var zipper = new (window.ForgeJS.require('tools/forgejs/forge/world-backup.js').ZipperUtil)({
      now: function () { return new Date(); },
      savesDirectory: function () { return base; },
      join: function (dir, name) { return dir + '/' + name; },
      list: function (dir) {
        if (listings.has(dir)) return listings.get(dir);
        return file(dir).then(function (item) {
          return ctmFilesystemCall(function () { return nleiv_VFile2_listFilenames(item, 1); });
        }).then(function (list) {
          var raw = list && list.$array1 && list.$array1.data, prefix = dir + '/';
          var indexes = new Map();
          for (var i = 0; raw && i < list.$size0; i++) {
            var path = $rt_ustr(raw[i]);
            if (path.indexOf(prefix) !== 0) continue;
            var parts = path.slice(prefix.length).split('/'), parent = dir;
            if (parts.some(function (part) { return !part || part === '.' || part === '..' || /[\\:\x00-\x1f]/.test(part); })) continue;
            for (var n = 0; n < parts.length; n++) {
              if (!indexes.has(parent)) indexes.set(parent, new Map());
              indexes.get(parent).set(parts[n], { name: parts[n], directory: n + 1 < parts.length });
              parent += '/' + parts[n];
            }
          }
          if (!indexes.has(dir)) throw new Error('World folder not found: ' + folder);
          if (dir === base + '/' + folder && indexes.get(dir).get('level.dat')?.directory !== false) {
            throw new Error('No level.dat found in world folder: ' + folder);
          }
          indexes.forEach(function (children, parent) { listings.set(parent, Array.from(children.values())); });
          return listings.get(dir);
        });
      },
      read: function (path) {
        if (!idle()) throw new Error('World state changed during backup');
        return file(path).then(function (item) {
          return ctmFilesystemCall(function () { return nleiv_VFile2_getAllBytes(item); });
        }).then(function (bytes) {
          if (!bytes || !bytes.data) throw new Error('Could not read ' + path);
          size += bytes.data.length;
          if (size > 128 * 1024 * 1024) throw new Error('World exceeds the 128 MiB browser backup limit');
          return new Uint8Array(bytes.data);
        });
      },
      write: function (path, bytes) {
        if (!idle()) throw new Error('World state changed during backup');
        return file(path).then(async function (item) {
          if (await ctmFilesystemCall(function () { return nleiv_VFile2_exists(item); })) {
            throw new Error('A backup with this timestamp already exists');
          }
          var data = $rt_createByteArrayFromData(new Int8Array(bytes));
          await ctmFilesystemCall(function () {
            if (!$rt_resuming() && !idle()) throw new Error('World state changed during backup');
            return nleiv_VFile2_setAllBytes(item, data);
          });
          if (!(await ctmFilesystemCall(function () { return nleiv_VFile2_exists(item); }))) {
            throw new Error('Backup archive could not be written');
          }
        });
      }
    });
    worldBackups.add(folder);
    return zipper.backupWorld(folder).finally(function () { worldBackups.delete(folder); });
  };
  // Restore to a new folder, never in place. Register it in the save picker
  // only after every archived file has been written and the save is readable.
  var restoringForgeWorld = false;
  C.restoreForgeWorld = async function (archive, folder) {
    var game = mc(), loader = game?.$saveLoader, root = loader?.$savesDirectory;
    function idle() {
      return root && !game.$world && (nles_SingleplayerServerController_statusState === 0 ||
        nles_SingleplayerServerController_statusState === -2);
    }
    function valid(name) { return typeof name === 'string' && !!name && !/^[.]{1,2}$|[\\/:\x00-\x1f]/.test(name); }
    if (!valid(archive) || !archive.toLowerCase().endsWith('.zip') || !valid(folder) || folder.toLowerCase().endsWith('.zip')) {
      throw new Error('Specify a backup ZIP filename and a new world folder name');
    }
    if (!idle()) throw new Error('Stop the singleplayer world before restoring a backup');
    if (restoringForgeWorld) throw new Error('Another world restore is already running');
    restoringForgeWorld = true;
    var written = [], indexAttempted = false;
    function call(fn) {
      return ctmFilesystemCall(function () {
        if (!$rt_resuming() && !idle()) throw new Error('World state changed during restore');
        return fn();
      });
    }
    async function file(path) {
      var item = new nleiv_VFile2();
      var parts = $rt_createArrayFromData(jl_Object, [root, $rt_str(path)]);
      await call(function () { return nleiv_VFile2__init_(item, parts); });
      item.$myFilesystem = root.$myFilesystem;
      item.$myFilesystemProvider = root.$myFilesystemProvider;
      return item;
    }
    function text(value) { return value == null ? '' : $rt_ustr(value); }
    try {
      var source = await file(archive), dest = await file(folder);
      var oldFiles = await call(function () { return nleiv_VFile2_listFilenames(dest, 1); });
      if (oldFiles?.$size0 || await call(function () { return nleiv_VFile2_exists(dest); })) throw new Error('Restore destination already exists');
      await call(function () { return nmws_SaveFormatOld_$callClinit(); });
      var index = nmws_SaveFormatOld_worldsList;
      var previous = text(await call(function () { return nleiv_VFile2_getAllChars(index); }));
      if (previous.split(/\r?\n/).some(function (name) { return name.toLowerCase() === folder.toLowerCase(); })) {
        throw new Error('Restore destination already exists in the world list');
      }
      var bytes = await call(function () { return nleiv_VFile2_getAllBytes(source); });
      if (!bytes?.data) throw new Error('Backup archive not found');
      var entries = window.ForgeJS.require('tools/forgejs/forge/world-backup.js').readWorldBackup(new Uint8Array(bytes.data.buffer, bytes.data.byteOffset, bytes.data.byteLength));
      for (var entry of entries) {
        var item = await file(folder + '/' + entry[0]);
        if (await call(function () { return nleiv_VFile2_exists(item); })) throw new Error('Restore destination changed while writing');
        var payload = $rt_createByteArrayFromData(new Int8Array(entry[1]));
        written.push(item);
        await call(function () { return nleiv_VFile2_setAllBytes(item, payload); });
        if (!(await call(function () { return nleiv_VFile2_exists(item); }))) throw new Error('Could not write restored file: ' + entry[0]);
      }
      var name = $rt_str(folder);
      if (!(await call(function () { return nmws_SaveFormatOld_getWorldInfo(loader, name); }))) throw new Error('Restored level.dat is not a readable world');
      if (text(await call(function () { return nleiv_VFile2_getAllChars(index); })) !== previous) throw new Error('World list changed during restore');
      var newIndex = $rt_str(previous.replace(/[\r\n]+$/, '') + (previous.trim() ? '\n' : '') + folder);
      indexAttempted = true;
      await call(function () { return nleiv_VFile2_setAllChars(index, newIndex); });
      if (text(await call(function () { return nleiv_VFile2_getAllChars(index); })) !== $rt_ustr(newIndex)) throw new Error('Could not update the save picker');
      return folder;
    } catch (error) {
      // After the index write has started, leave the complete save intact in
      // case the index commit succeeded but its verification was interrupted.
      if (!indexAttempted && idle()) {
        for (var part of written) {
          try { await call(function () { return nleiv_VFile2_delete(part); }); } catch (_) { /* best effort */ }
        }
      }
      throw error;
    } finally { restoringForgeWorld = false; }
  };
  C.skyReleaseTextures = function (handles) {
    handles.reduce(function (chain, handle) {
      return chain.then(function () {
        return ctmFilesystemCall(function () { return nleo_GlStateManager_deleteTexture(handle); });
      });
    }, Promise.resolve()).catch(function () { /* leave cleanup to the client at exit */ });
  };
  function ctmMountedFile(pack, path) {
    var file = new nleiv_VFile2();
    var parts = $rt_createArrayFromData(jl_Object, [pack.$prefix, pack.$resourcePackFile, $rt_str(path)]);
    return ctmFilesystemCall(function () { return nleiv_VFile2__init_(file, parts); })
      .then(function () { return file; });
  }
  function readMountedPack(item, picturesFor, sky) {
    if (!ctmMounted || ctmMounted.indexOf(item) < 0) return Promise.reject(new Error('pack is no longer mounted'));
    var pack = item.handle;
    var files = new Map();
    var size = 0;
    function readPaths(paths) {
      if (paths.length > 4096) throw new Error('mounted pack exceeds 4096 files per stage');
      return paths.reduce(function (chain, path) {
        return chain.then(function () {
          if (!ctmMounted || ctmMounted.indexOf(item) < 0) throw new Error('pack changed during mounted read');
          if (files.has(path) || !/^assets\/[^/]+\//.test(path) || /[\\\x00-\x1f]/.test(path) ||
              path.split('/').some(function (part) { return !part || part !== part.trim() || part === '.' || part === '..'; })) return;
          return ctmMountedFile(pack, path).then(function (file) {
            return ctmFilesystemCall(function () { return nleiv_VFile2_getAllBytes(file); });
          }).then(function (bytes) {
            if (!bytes || !bytes.data) return;
            size += bytes.data.length;
            if (size > 32 * 1024 * 1024) throw new Error('mounted pack exceeds 32 MiB');
            files.set(path, new Uint8Array(bytes.data));
          });
        });
      }, Promise.resolve());
    }
    function listValues(list, visit) {
      var data = list && list.$array1 && list.$array1.data;
      for (var i = 0; data && i < list.$size0; i++) visit($rt_ustr(data[i]));
    }
    function isRule(path) {
      return /^assets\/[^/]+\/(?:optifine|mcpatcher)\/ctm\/.*\.properties$/i.test(path);
    }
    var stats = { indexEntries: 0, indexRules: 0, folderRules: 0, usedFolderFallback: false };
    if (sky) item.skyReadStats = stats;
    else item.readStats = stats;
    function readFolder(path) {
      return ctmMountedFile(pack, path).then(function (folder) {
        return ctmFilesystemCall(function () { return nleiv_VFile2_listFilenames(folder, 1); })
          .then(function (list) {
            var paths = [];
            var base = $rt_ustr(folder.$path0) + '/';
            listValues(list, function (name) {
              if (name.indexOf(base) !== 0) return;
              var relative = path + '/' + name.slice(base.length);
              if (sky ? /\.properties$/i.test(relative) : isRule(relative)) paths.push(relative);
            });
            stats.folderRules += paths.length;
            return readPaths(paths);
          });
      });
    }
    if (sky) {
      return readFolder('assets/minecraft/mcpatcher/sky').then(function () {
        return readFolder('assets/minecraft/optifine/sky');
      }).then(function () {
        return readPaths(picturesFor(files).concat('assets/minecraft/textures/environment/clouds.png'));
      }).then(function () { return files; });
    }
    var index = pack.$resourceIndex
      ? ctmFilesystemCall(function () { return nlem_ResourceIndex_getPropertiesFiles(pack.$resourceIndex); })
      : Promise.resolve(null);
    return index.then(function (list) {
      var paths = [];
      listValues(list, function (path) {
        stats.indexEntries++;
        path = path.replace(/^\/+/, '');
        if (!/^assets\//.test(path)) path = 'assets/minecraft/' + path;
        if (isRule(path)) paths.push(path);
      });
      stats.indexRules = paths.length;
      return readPaths(paths);
    }).then(function () {
      if (files.size) return;
      stats.usedFolderFallback = true;
      return readFolder('assets/minecraft/mcpatcher/ctm').then(function () {
        return readFolder('assets/minecraft/optifine/ctm');
      });
    }).then(function () { return readPaths(picturesFor(files)); })
      .then(function () { return files; });
  }
  C.ctmReadMountedPack = function (item, picturesFor) { return readMountedPack(item, picturesFor, false); };
  C.skyReadMountedPack = function (item, picturesFor) { return readMountedPack(item, picturesFor, true); };

  var ctmInstalled = false;
  function installCtm() {
    if (ctmInstalled) return ctmState.hooked;
    ctmInstalled = true;
    ctmState.installed = true;
    /* the client asks its resource manager for the file behind a sprite's name; for the pictures
     * this seam holds, the answer is here rather than "not found" */
    ctmState.resourceHook = C.wrap('nmcr_SimpleReloadableResourceManager_getResource', function (original) {
      return function (manager, location) {
        try {
          var served = ctmServe(location);
          if (served) return served;
        } catch (e) {
          if (!ctmState.error) ctmState.error = 'serve: ' + (e && e.message ? e.message : e);
        }
        return original.apply(this, arguments);
      };
    });

    /* the atlas build is where the pictures can still be given a place */
    var atlas = C.wrap('nmcrt_TextureMap_loadTextureAtlas', function (original) {
      return function (map) {
        var blocks = false;
        try { blocks = !!map && ctmIsBlocksAtlas(map); } catch (e) { blocks = false; }
        if (blocks) { try { ctmRegister(map); } catch (e2) { ctmState.error = 'atlas: ' + (e2 && e2.message ? e2.message : e2); } }
        var out = original.apply(this, arguments);
        if (blocks) { try { ctmVerify(map); } catch (e3) { /* a report is not worth a failed atlas */ } }
        return out;
      };
    });

    C.wrap('nmcrc_RenderChunk_rebuildChunk', function (original) {
      return function (chunk) {
        var previous = ctmMeshingChunk;
        ctmMeshingChunk = chunk;
        try { return original.apply(this, arguments); }
        finally { ctmMeshingChunk = previous; }
      };
    });

    /* the two paths that turn a block's quads into vertices; between them they are every face */
    ctmState.hooked = [
      'smooth: ' + C.wrap('nmcr_BlockModelRenderer_renderQuadsSmooth', function (original) {
        return function ($this, $access, $state, $pos, $buffer, $list) {
          var swapped = null;
          try { swapped = ctmSwap($state, $pos, $access, $list); }
          catch (e) { ctmCount('smooth exception'); if (!ctmState.error) ctmState.error = 'smooth: ' + (e && e.message ? e.message : e); }
          if (!swapped) return original.apply(this, arguments);
          var args = Array.prototype.slice.call(arguments);
          args[5] = swapped;
          return original.apply(this, args);
        };
      }),
      'flat: ' + C.wrap('nmcr_BlockModelRenderer_renderQuadsFlat', function (original) {
        return function ($this, $access, $state, $pos, $brightness, $own, $buffer, $list) {
          var swapped = null;
          try { swapped = ctmSwap($state, $pos, $access, $list); }
          catch (e) { ctmCount('flat exception'); if (!ctmState.error) ctmState.error = 'flat: ' + (e && e.message ? e.message : e); }
          if (!swapped) return original.apply(this, arguments);
          var args = Array.prototype.slice.call(arguments);
          args[7] = swapped;
          return original.apply(this, args);
        };
      }),
      'atlas: ' + atlas,
      'resource: ' + ctmState.resourceHook
    ].join(', ');
    if (window.console) window.console.log('[forgejs] connected textures: ' + ctmState.hooked);
    return ctmState.hooked;
  }

  /**
   * The packs the game itself has, in the game's own words.
   *
   * Not the page's opinion of them, and not a storage scan: this walks the client's
   * own repository — the entries it is drawing with, the settings list they are built
   * from, and everything it has installed — and prints each pack's name beside the
   * file it came from. Whatever the page thinks it read, this is what the game has,
   * and if the two disagree the file paths say why.
   */
  C.packDump = function () {
    var out = [];
    function keysOf(o) {
      try { return (o && (typeof o === 'object' || typeof o === 'function')) ? Object.keys(o) : []; }
      catch (e) { return []; }
    }
    function get(o, name) {
      if (!o || (typeof o !== 'object' && typeof o !== 'function')) return undefined;
      var spellings = ['$' + name, name, '_' + name];
      for (var i = 0; i < spellings.length; i++) {
        try { if (o[spellings[i]] !== undefined) return o[spellings[i]]; } catch (e) { /* next */ }
      }
      return undefined;
    }
    function asText(value) {
      if (value === null || value === undefined) return null;
      if (typeof value === 'string') return value;
      var native = get(value, 'nativeString');
      if (typeof native === 'string') return native;
      try {
        var text = String(value);
        return text === '[object Object]' ? null : text;
      } catch (e) { return null; }
    }
    function textLike(o, pattern) {
      var keys = keysOf(o);
      for (var i = 0; i < keys.length; i++) {
        if (!pattern.test(keys[i])) continue;
        var value;
        try { value = o[keys[i]]; } catch (e) { continue; }
        var text = asText(value);
        if (text) return text;
      }
      return null;
    }
    function listOf(list) {
      if (!list) return null;
      if (Array.isArray(list)) return list;
      var holder = get(list, 'array1') || get(list, 'array');
      var data = holder && holder.data;
      if (!Array.isArray(data)) return null;
      var size = get(list, 'size0');
      return (typeof size === 'number' && size < data.length) ? data.slice(0, size) : data;
    }
    var game = null;
    try {
      var table = (window.__forgejsRun && window.__forgejsRun.classTable) || null;
      var name = (table && table['net.minecraft.client.Minecraft']) || 'nmc_Minecraft';
      game = C.lookup(name + '_theMinecraft');
      out.push('minecraft: ' + name + (game ? ' (instance)' : ' (NO INSTANCE)'));
    } catch (e) { out.push('minecraft: cannot be asked (' + (e && e.message ? e.message : e) + ')'); }
    if (!game) return out.join('\n');
    var selected = null, installed = null, settings = null;
    var outer = keysOf(game);
    for (var i = 0; i < outer.length; i++) {
      var holder;
      try { holder = game[outer[i]]; } catch (e) { continue; }
      if (!holder || typeof holder !== 'object') continue;
      var inner = keysOf(holder);
      for (var j = 0; j < inner.length; j++) {
        if (/allentries|entriesall|all$/i.test(inner[j])) { if (!installed) installed = listOf(holder[inner[j]]); continue; }
        if (/repositoryentries/i.test(inner[j])) { if (!selected) selected = listOf(holder[inner[j]]); continue; }
        if (/resourcepacks?$/i.test(inner[j]) && !/incompatible/i.test(inner[j])) {
          if (!settings) settings = listOf(holder[inner[j]]);
        }
      }
    }
    function dump(label, list) {
      if (!list) { out.push(label + ': not found'); return; }
      out.push(label + ': ' + list.length);
      list.slice(0, 80).forEach(function (item, at) {
        if (typeof item === 'string') { out.push('  ' + (at + 1) + '. ' + item); return; }
        var pack = get(item, 'reResourcePack') || get(item, 'resourcePack') || item;
        var shown = textLike(pack, /displayname|packname|^name$/i) || '?';
        var file = textLike(pack, /resourcepack.*file|^file$/i) || '?';
        out.push('  ' + (at + 1) + '. ' + shown + '  <-  ' + file);
      });
    }
    dump('mounted (the entries it draws with)', selected);
    dump('settings.resourcePacks', settings);
    dump('installed (everything it has)', installed);
    return out.join('\n');
  };

  /** the page's way in: called once the client is up, and once only */
  C.ctmInstall = function () {
    try { return installCtm(); } catch (e) { return 'failed: ' + (e && e.message ? e.message : e); }
  };

  C.v = 2;

  /* last, because these need C.wrapMethod and C.wrap and the helpers above them.
   * Gated by the bisect: a bundle that is not this launch's is not installed at all. */
  if (C.only('menu')) {
    installScreenHooks();
    installLANWhitelist();
    C.wrapMethod('nlesg_GuiShareToLan', '$initGui', function (original) {
      return function () {
        var out = original.apply(this, arguments);
        if (!$rt_suspending()) installWhitelistButton(this);
        return out;
      };
    });
    try { installFriendConnection(); } catch (e) { fail('friend connection hooks', e); }
  try { installCrispWorldQueue(); } catch (e) { fail('Crisp world hooks', e); }
  }
  if (C.only('screen')) { installStartupSkip(); installScreenQueue(); }
  /* The connected-texture seam is installed here, at the end of the client's own body,
   * and not once the page decides the client is "up".
   *
   * That gate was the whole feature going quiet: the install waited for the client's title
   * screen, and a launch that goes straight into a world -- or a server -- never draws one,
   * so the two wrappers were never placed. Everything else still ran: the packs were read,
   * the pictures were written into the atlas, and not one face was ever asked about,
   * because the code that asks them was not there. A wrapper is a page-level assignment;
   * there is nothing here that needs the client to have started. */

  installForgeServerShims();

  if (C.only('ctm')) { try { installCtm(); } catch (e4) { /* reported below */ } }

  if (window.console) window.console.log('[forgejs] epilogue live inside the client');
  } catch (e) {
    try {
      var B2 = window.forgejsBridge = window.forgejsBridge || {};
      B2.error = 'epilogue: ' + (e && e.message ? e.message : String(e));
      if (window.console) window.console.warn('[forgejs] ' + B2.error);
    } catch (x) { /* nothing left to report to */ }
  }
})();
