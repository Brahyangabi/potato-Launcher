FROM eclipse-temurin:17-jre-jammy

ADD --chmod=644 --checksum=sha256:468cb07eb7ca466b21b439be75156d3d01579327f4c6dae5b67d471137a64208 https://github.com/lax1dude/eaglerxserver/releases/download/v1.1.1/EaglerXServer.jar /opt/pilot-plugins/EaglerXServer.jar
ADD --chmod=644 --checksum=sha256:4dc2d19d81a0577230c0b3c06a9563c7c9aceb44acc19604770ec9d7bfc6903a https://github.com/lenis0012/LoginSecurity/releases/download/v3.3.1/LoginSecurity-Spigot-3.3.1.jar /opt/pilot-plugins/LoginSecurity.jar
ADD --chmod=644 --checksum=sha256:3a2041807f492dcdc34ebb324a287414946e3e05ec3df6fd03f5b5f7d9afc210 https://fill-data.papermc.io/v1/objects/3a2041807f492dcdc34ebb324a287414946e3e05ec3df6fd03f5b5f7d9afc210/paper-1.12.2-1620.jar /opt/paper-1.12.2-1620.jar
COPY --chmod=755 start.sh /opt/realms-start.sh
COPY --chmod=644 cloud-slot.py /opt/cloud-slot.py
COPY --chmod=644 managed-slot.py /opt/managed-slot.py
RUN apt-get update && apt-get install --no-install-recommends -y python3 && rm -rf /var/lib/apt/lists/*

# Legacy Paperclip needs more heap to patch the vanilla JAR than the free
# service can afford at runtime. Prepare and verify the cache at image build.
WORKDIR /opt/paper-bootstrap
RUN java -Xmx1G -Dpaperclip.patchonly=true -jar /opt/paper-1.12.2-1620.jar \
    && test -s cache/patched_1.12.2.jar \
    && rm -f cache/mojang_1.12.2.jar \
    && chmod 0644 cache/patched_1.12.2.jar

# Render supplies PORT; preserve the same non-root user in CI and on Render.
RUN mkdir -p /data && chown 1000:1000 /data && chmod 0755 /opt/pilot-plugins && chmod 0644 /opt/pilot-plugins/*.jar /opt/paper-1.12.2-1620.jar
WORKDIR /data
USER 1000:1000
ENV MALLOC_ARENA_MAX=1
ENTRYPOINT ["python3", "/opt/cloud-slot.py"]
