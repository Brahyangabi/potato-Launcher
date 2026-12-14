FROM itzg/minecraft-server:java17

ADD --chmod=644 --checksum=sha256:468cb07eb7ca466b21b439be75156d3d01579327f4c6dae5b67d471137a64208 https://github.com/lax1dude/eaglerxserver/releases/download/v1.1.1/EaglerXServer.jar /plugins/EaglerXServer.jar
ADD --chmod=644 --checksum=sha256:4dc2d19d81a0577230c0b3c06a9563c7c9aceb44acc19604770ec9d7bfc6903a https://github.com/lenis0012/LoginSecurity/releases/download/v3.3.1/LoginSecurity-Spigot-3.3.1.jar /plugins/LoginSecurity.jar
ADD --chmod=644 --checksum=sha256:3a2041807f492dcdc34ebb324a287414946e3e05ec3df6fd03f5b5f7d9afc210 https://fill-data.papermc.io/v1/objects/3a2041807f492dcdc34ebb324a287414946e3e05ec3df6fd03f5b5f7d9afc210/paper-1.12.2-1620.jar /opt/paper-1.12.2-1620.jar
COPY --chmod=755 start.sh /opt/realms-start.sh

ENV TYPE=PAPER VERSION=1.12.2 PAPER_CUSTOM_JAR=/opt/paper-1.12.2-1620.jar \
    INIT_MEMORY=96M MAX_MEMORY=240M USE_AIKAR_FLAGS=false \
    JVM_OPTS="-XX:+UseSerialGC -XX:ActiveProcessorCount=1 -Xss256k -XX:MaxMetaspaceSize=96M -XX:MaxDirectMemorySize=48M -XX:ReservedCodeCacheSize=16M" \
    MALLOC_ARENA_MAX=1 ENABLE_RCON=false ENABLE_QUERY=false \
    ONLINE_MODE=false ENABLE_WHITELIST=true MAX_PLAYERS=2 VIEW_DISTANCE=3 \
    SPAWN_PROTECTION=0 ENABLE_COMMAND_BLOCK=false \
    MOTD="Potato Realms - disposable test"

ENTRYPOINT ["/opt/realms-start.sh"]
