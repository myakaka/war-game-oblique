FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
COPY public ./public
# 게임 파일은 이미지에 넣지 않고 compose 가 /game 에 읽기 전용으로 마운트한다 (게임을 고치면 재빌드 없이 반영)
ENV GAME_ROOT=/game PORT=8090 HOST=0.0.0.0
USER node
EXPOSE 8090
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8090/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "src/index.js"]
