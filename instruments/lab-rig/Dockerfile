FROM node:22-slim

# apt 源可由构建参数覆盖；默认是 Debian 官方源，便于公开复现。
ARG DEBIAN_MIRROR=deb.debian.org

# 构建期的加速器只在 build 时有效，不留在镜像里。
ARG HTTP_PROXY
ARG HTTPS_PROXY
ARG NO_PROXY

# 只要两样：git 是实验里的取证工具（agent 会用它），procps 给 ps。
# 不装 ca-certificates —— node:22-slim 自带，重装会白拉一遍索引。
RUN if [ -f /etc/apt/sources.list.d/debian.sources ]; then \
      sed -i "s|deb.debian.org|${DEBIAN_MIRROR}|g; s|security.debian.org|${DEBIAN_MIRROR}|g" \
        /etc/apt/sources.list.d/debian.sources; \
    else \
      sed -i "s|deb.debian.org|${DEBIAN_MIRROR}|g; s|security.debian.org|${DEBIAN_MIRROR}|g" \
        /etc/apt/sources.list; \
    fi \
 && apt-get -o Acquire::Retries=2 update \
 && apt-get install -y --no-install-recommends git procps \
 && rm -rf /var/lib/apt/lists/*

ENV CI=1 \
    PNPM_HOME=/opt/pnpm \
    PATH=/opt/pnpm:$PATH

# pnpm 直接装进镜像。corepack 的 shim 首次调用会从 registry 下载 pnpm 本体，
# 而每个副本的 HOME 都是新的——那等于每次 run 都下载一遍，慢网络下就是「卡住」。
# 先摘掉 corepack 的 shim，再装真 pnpm：顺序反了会把刚装好的删掉。
RUN corepack disable || true
RUN npm i -g pnpm@12.29.0 --registry=https://registry.npmjs.org \
 && mv /usr/local/bin/pnpm /usr/local/bin/pnpm.real \
 && cp /dev/null /usr/local/bin/pnpm.tmp && rm -f /usr/local/bin/pnpm.tmp

# 万一还有别的 shim 走了 corepack，让它快速失败而不是挂在那里。
ENV COREPACK_ENABLE_NETWORK=0

# pnpm 的垫片：跳过「跑脚本前先校验并重装依赖」那一步（容器里 store 路径对不上，
# 重装会卡在网络上）。真 pnpm 在上一步已改名 pnpm.real。必须在它之后 COPY，
# 否则 mv 会把垫片改名走。
COPY bin/pnpm-shim.sh /usr/local/bin/pnpm
RUN chmod 0755 /usr/local/bin/pnpm

# 模板在 build-image.sh 里准备好：源码 + 已安装的依赖 + 已构建的 dist。
# 镜像层只装一份，副本靠 cp -al 硬链接。
WORKDIR /opt/cell
COPY .build/template/ /opt/cell/

# 不写 USER：rootless podman 里容器内的 root 就是宿主用户，副本才不会变成
# 一堆改不动的文件。容器内 uid 1000 是宿主上的另一个（subuid）用户。
WORKDIR /opt/cell
