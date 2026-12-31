# ---- stage 1: compile Bambu Studio (headless; no X needed for CLI slicing) ----
FROM ubuntu:24.04 AS builder
RUN apt-get update && \
    echo 'debconf debconf/frontend select Noninteractive' | debconf-set-selections
RUN echo deb-src http://archive.ubuntu.com/ubuntu \
    $(cat /etc/*release | grep VERSION_CODENAME | cut -d= -f2) main universe >> /etc/apt/sources.list
RUN apt-get update && apt-get install -y \
    autoconf build-essential cmake curl xvfb \
    eglexternalplatform-dev extra-cmake-modules file git \
    gstreamer1.0-plugins-bad gstreamer1.0-libav \
    libcairo2-dev libcurl4-openssl-dev libdbus-1-dev libglew-dev \
    libglu1-mesa-dev libgstreamer1.0-dev libgstreamer-plugins-base1.0-dev \
    libgstreamer-plugins-good1.0-dev libgtk-3-dev libosmesa6-dev \
    libsecret-1-dev libsoup2.4-dev libssl3 libssl-dev libudev-dev \
    libwayland-dev libxkbcommon-dev locales locales-all m4 pkgconf sudo \
    wayland-protocols libwebkit2gtk-4.1-dev wget
ENV LC_ALL=en_US.utf8
RUN locale-gen $LC_ALL
ENV SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt
COPY ./ /BambuStudio
WORKDIR /BambuStudio
RUN ./BuildLinux.sh -u && ./BuildLinux.sh -d && ./BuildLinux.sh -s

# ---- stage 2: build web server + client ----
FROM node:22-bookworm-slim AS webbuild
WORKDIR /w
COPY web/server/package.json web/server/package-lock.json ./server/
RUN cd server && npm ci
COPY web/server ./server
RUN cd server && npm run build
COPY web/client/package.json web/client/package-lock.json ./client/
RUN cd client && npm ci
COPY web/client ./client
RUN cd client && npm run build

# ---- stage 3: runtime ----
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
    libgtk-3-0 libglib2.0-0 libxkbcommon0 libgl1 libegl1 libnss3 \
    libdbus-1-3 libsecret-1-0 libsoup2.4-1 libgstreamer1.0-0 \
    gstreamer1.0-libav ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY --from=builder /BambuStudio/build/package /opt/bambu
COPY --from=webbuild /w/server/dist /app/server/dist
COPY --from=webbuild /w/server/node_modules /app/server/node_modules
COPY --from=webbuild /w/client/dist /opt/web
WORKDIR /app
ENV LD_LIBRARY_PATH=/opt/bambu/bin \
    SLICER_BIN=/opt/bambu/bin/bambu-studio \
    DATA_DIR=/data \
    WEB_ROOT=/opt/web \
    PORT=8080
VOLUME /data
EXPOSE 8080
CMD ["node", "/app/server/dist/index.js"]