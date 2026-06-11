(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const stage = document.getElementById("gameStage");
  const scoreEl = document.getElementById("score");
  const speedEl = document.getElementById("speed");
  const finalScoreEl = document.getElementById("finalScore");
  const bestScoreEl = document.getElementById("bestScore");
  const startScreen = document.getElementById("startScreen");
  const gameOverScreen = document.getElementById("gameOverScreen");
  const startButton = document.getElementById("startButton");
  const restartButton = document.getElementById("restartButton");
  const soundButton = document.getElementById("soundButton");
  const leftButton = document.getElementById("leftButton");
  const rightButton = document.getElementById("rightButton");

  const WORLD = { width: 420, height: 720 };
  const ROAD = { left: 58, right: 362, lanes: 3 };
  const LANE_WIDTH = (ROAD.right - ROAD.left) / ROAD.lanes;
  const CAR_COLORS = ["#ff4568", "#ffd166", "#8d7aff", "#f4f8ff", "#45d6a3"];
  const STORAGE_KEY = "neon-drive-best";
  const FUEL_BONUS = 250;
  const BASE_ROAD_SPEED = 330;
  const BASE_DISPLAY_SPEED = 120;

  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let animationId = 0;
  let lastTime = 0;
  let audioContext = null;
  let soundOn = false;
  let state = "idle";
  let score = 0;
  let roadOffset = 0;
  let spawnTimer = 0;
  let fuelTimer = 0;
  let flash = 0;
  let shake = 0;
  let obstacles = [];
  let collectibles = [];
  let particles = [];
  let scorePopups = [];
  let stars = [];
  let fuelCollected = 0;
  const mountainPoints = Array.from({ length: 13 }, (_, index) => {
    const x = index * 35;
    return { x, y: 205 + Math.sin(x * 0.055) * 16 + ((index * 17) % 7) };
  });

  const player = {
    lane: 1,
    targetX: laneCenter(1),
    x: laneCenter(1),
    y: 594,
    width: 54,
    height: 96,
    tilt: 0,
  };

  function laneCenter(lane) {
    return ROAD.left + LANE_WIDTH * (lane + 0.5);
  }

  function resizeCanvas() {
    const rect = stage.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    scale = Math.min(rect.width / WORLD.width, rect.height / WORLD.height);
    offsetX = (rect.width - WORLD.width * scale) / 2;
    offsetY = (rect.height - WORLD.height * scale) / 2;
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * offsetX, dpr * offsetY);
    draw();
  }

  function resetGame() {
    score = 0;
    roadOffset = 0;
    spawnTimer = 0.8;
    fuelTimer = 2.4;
    flash = 0;
    shake = 0;
    obstacles = [];
    collectibles = [];
    particles = [];
    scorePopups = [];
    fuelCollected = 0;
    player.lane = 1;
    player.x = laneCenter(1);
    player.targetX = player.x;
    player.tilt = 0;
    updateHud(0);
  }

  function startGame() {
    resetGame();
    state = "playing";
    startScreen.classList.add("is-hidden");
    gameOverScreen.classList.add("is-hidden");
    playTone(180, 0.12, "sine", 0.04);
    lastTime = performance.now();
    cancelAnimationFrame(animationId);
    animationId = requestAnimationFrame(loop);
  }

  function endGame() {
    if (state !== "playing") return;
    state = "gameover";
    shake = 16;
    flash = 1;
    createCrashParticles();
    playCrash();

    const roundedScore = Math.floor(score);
    const previousBest = Number(localStorage.getItem(STORAGE_KEY) || 0);
    const best = Math.max(previousBest, roundedScore);
    localStorage.setItem(STORAGE_KEY, String(best));
    finalScoreEl.textContent = roundedScore.toLocaleString("ko-KR");
    bestScoreEl.textContent = best.toLocaleString("ko-KR");

    window.setTimeout(() => {
      gameOverScreen.classList.remove("is-hidden");
    }, 480);
  }

  function movePlayer(direction) {
    if (state !== "playing") return;
    const nextLane = Math.max(0, Math.min(ROAD.lanes - 1, player.lane + direction));
    if (nextLane === player.lane) return;
    player.lane = nextLane;
    player.targetX = laneCenter(nextLane);
    player.tilt = direction * 0.18;
    playTone(260, 0.06, "triangle", 0.025);
  }

  function getSpeedMultiplier(currentScore = score) {
    if (currentScore >= 6000) return 2;
    if (currentScore >= 5000) return 1.8;
    if (currentScore >= 4000) return 1.6;
    if (currentScore >= 3000) return 1.4;
    if (currentScore >= 2000) return 1.2;
    return 1;
  }

  function getDifficulty() {
    const speedMultiplier = getSpeedMultiplier();
    return {
      speedMultiplier,
      roadSpeed: BASE_ROAD_SPEED * speedMultiplier,
      spawnInterval: 1.05 / speedMultiplier,
      displaySpeed: Math.round(BASE_DISPLAY_SPEED * speedMultiplier),
    };
  }

  function loop(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.035);
    lastTime = now;
    update(dt);
    draw();
    animationId = requestAnimationFrame(loop);
  }

  function update(dt) {
    if (flash > 0) flash = Math.max(0, flash - dt * 2.5);
    if (shake > 0) shake = Math.max(0, shake - dt * 28);

    if (state !== "playing") {
      updateParticles(dt);
      return;
    }

    const difficulty = getDifficulty();
    score += dt * 16 * difficulty.speedMultiplier;
    roadOffset = (roadOffset + difficulty.roadSpeed * dt) % 120;
    spawnTimer -= dt;
    fuelTimer -= dt;

    const previousX = player.x;
    player.x += (player.targetX - player.x) * Math.min(1, dt * 12);
    player.tilt += (0 - player.tilt) * Math.min(1, dt * 8);
    if (Math.abs(player.x - previousX) < 0.05) player.tilt *= 0.9;

    if (spawnTimer <= 0) {
      spawnObstacle();
      const jitter = Math.random() * 0.28 - 0.14;
      spawnTimer = difficulty.spawnInterval + jitter / difficulty.speedMultiplier;
    }

    if (fuelTimer <= 0) {
      spawnFuel();
      fuelTimer = (3.2 + Math.random() * 2.4) / difficulty.speedMultiplier;
    }

    for (const obstacle of obstacles) {
      obstacle.y += difficulty.roadSpeed * obstacle.speedRatio * dt;
      obstacle.pulse += dt;
    }
    obstacles = obstacles.filter((obstacle) => obstacle.y < WORLD.height + 140);

    for (const collectible of collectibles) {
      collectible.y += difficulty.roadSpeed * collectible.speedRatio * dt;
      collectible.rotation += dt * 2.4;
    }
    collectibles = collectibles.filter((collectible) => collectible.y < WORLD.height + 80);

    if (checkCollisions()) {
      endGame();
    } else {
      checkCollectibles();
    }

    updateParticles(dt);
    updateScorePopups(dt);
    updateHud(difficulty.displaySpeed);
  }

  function spawnObstacle() {
    const occupiedNearTop = new Set(
      obstacles.filter((item) => item.y < 150).map((item) => item.lane),
    );
    for (const collectible of collectibles.filter((item) => item.y < 180)) {
      occupiedNearTop.add(collectible.lane);
    }
    const availableLanes = [0, 1, 2].filter((lane) => !occupiedNearTop.has(lane));
    if (!availableLanes.length) return;

    const lane = availableLanes[Math.floor(Math.random() * availableLanes.length)];
    const type = Math.random() > 0.84 ? "truck" : "car";
    const width = type === "truck" ? 60 : 52;
    const height = type === "truck" ? 112 : 88;

    obstacles.push({
      lane,
      x: laneCenter(lane),
      y: -height - 30,
      width,
      height,
      speedRatio: 0.74 + Math.random() * 0.13,
      color: CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)],
      type,
      pulse: Math.random() * Math.PI,
    });
  }

  function spawnFuel(forcedLane, forcedY) {
    const blockedLanes = new Set(obstacles.map((item) => item.lane));
    for (const collectible of collectibles.filter((item) => item.y < 180)) {
      blockedLanes.add(collectible.lane);
    }

    const availableLanes = [0, 1, 2].filter((lane) => !blockedLanes.has(lane));
    const lane =
      forcedLane ?? availableLanes[Math.floor(Math.random() * availableLanes.length)];
    if (lane === undefined || (forcedLane === undefined && !availableLanes.length)) return;

    collectibles.push({
      lane,
      x: laneCenter(lane),
      y: forcedY ?? -60,
      width: 38,
      height: 48,
      speedRatio: 0.88,
      rotation: Math.random() * Math.PI,
    });
  }

  function getPlayerBox() {
    return {
      left: player.x - player.width * 0.34,
      right: player.x + player.width * 0.34,
      top: player.y - player.height * 0.38,
      bottom: player.y + player.height * 0.38,
    };
  }

  function boxesOverlap(first, second) {
    return (
      first.left < second.right &&
      first.right > second.left &&
      first.top < second.bottom &&
      first.bottom > second.top
    );
  }

  function checkCollisions() {
    const playerBox = getPlayerBox();

    return obstacles.some((obstacle) => {
      const box = {
        left: obstacle.x - obstacle.width * 0.34,
        right: obstacle.x + obstacle.width * 0.34,
        top: obstacle.y - obstacle.height * 0.4,
        bottom: obstacle.y + obstacle.height * 0.4,
      };
      return boxesOverlap(playerBox, box);
    });
  }

  function checkCollectibles() {
    const playerBox = getPlayerBox();
    const remaining = [];

    for (const collectible of collectibles) {
      const box = {
        left: collectible.x - collectible.width * 0.42,
        right: collectible.x + collectible.width * 0.42,
        top: collectible.y - collectible.height * 0.42,
        bottom: collectible.y + collectible.height * 0.42,
      };

      if (boxesOverlap(playerBox, box)) {
        collectFuel(collectible);
      } else {
        remaining.push(collectible);
      }
    }
    collectibles = remaining;
  }

  function collectFuel(collectible) {
    score += FUEL_BONUS;
    fuelCollected += 1;
    createFuelParticles(collectible.x, collectible.y);
    scorePopups.push({
      x: collectible.x,
      y: collectible.y - 20,
      life: 0.9,
      maxLife: 0.9,
      text: `+${FUEL_BONUS}`,
    });
    playCollectSound();
  }

  function updateHud(displaySpeed) {
    scoreEl.textContent = String(Math.floor(score)).padStart(5, "0");
    speedEl.textContent = displaySpeed || 120;
  }

  function createCrashParticles() {
    for (let i = 0; i < 34; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const velocity = 80 + Math.random() * 260;
      particles.push({
        x: player.x,
        y: player.y - 20,
        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity,
        size: 2 + Math.random() * 5,
        life: 0.35 + Math.random() * 0.6,
        maxLife: 1,
        color: Math.random() > 0.5 ? "#ff4568" : "#ffd166",
      });
    }
  }

  function createFuelParticles(x, y) {
    for (let i = 0; i < 18; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const velocity = 45 + Math.random() * 130;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity,
        size: 2 + Math.random() * 4,
        life: 0.35 + Math.random() * 0.4,
        maxLife: 0.75,
        color: Math.random() > 0.45 ? "#55eaff" : "#ffd166",
        gravity: 80,
      });
    }
  }

  function updateParticles(dt) {
    for (const particle of particles) {
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vy += (particle.gravity ?? 260) * dt;
      particle.life -= dt;
    }
    particles = particles.filter((particle) => particle.life > 0);
  }

  function updateScorePopups(dt) {
    for (const popup of scorePopups) {
      popup.y -= 38 * dt;
      popup.life -= dt;
    }
    scorePopups = scorePopups.filter((popup) => popup.life > 0);
  }

  function draw() {
    ctx.save();
    ctx.clearRect(-offsetX / scale, -offsetY / scale, canvas.width, canvas.height);
    const shakeX = shake ? (Math.random() - 0.5) * shake : 0;
    const shakeY = shake ? (Math.random() - 0.5) * shake * 0.5 : 0;
    ctx.translate(shakeX, shakeY);

    drawBackground();
    drawRoad();
    drawCollectibles();
    drawObstacles();
    drawPlayer();
    drawParticles();
    drawScorePopups();

    if (flash > 0) {
      ctx.fillStyle = `rgba(255, 58, 91, ${flash * 0.3})`;
      ctx.fillRect(0, 0, WORLD.width, WORLD.height);
    }
    ctx.restore();
  }

  function drawBackground() {
    const sky = ctx.createLinearGradient(0, 0, 0, WORLD.height);
    sky.addColorStop(0, "#06111f");
    sky.addColorStop(0.55, "#0a1c2b");
    sky.addColorStop(1, "#040a11");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, WORLD.width, WORLD.height);

    if (!stars.length) {
      stars = Array.from({ length: 55 }, () => ({
        x: Math.random() * WORLD.width,
        y: Math.random() * 260,
        size: Math.random() * 1.4,
        alpha: 0.2 + Math.random() * 0.6,
      }));
    }

    for (const star of stars) {
      ctx.fillStyle = `rgba(180, 224, 255, ${star.alpha})`;
      ctx.fillRect(star.x, star.y, star.size, star.size);
    }

    ctx.fillStyle = "rgba(13, 32, 46, 0.9)";
    ctx.beginPath();
    ctx.moveTo(0, 270);
    for (const point of mountainPoints) {
      ctx.lineTo(point.x, point.y);
    }
    ctx.lineTo(WORLD.width, 340);
    ctx.lineTo(0, 340);
    ctx.closePath();
    ctx.fill();

    const glow = ctx.createRadialGradient(210, 250, 10, 210, 250, 210);
    glow.addColorStop(0, "rgba(57, 177, 235, 0.18)");
    glow.addColorStop(1, "rgba(57, 177, 235, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 80, WORLD.width, 360);
  }

  function drawRoad() {
    const shoulder = ctx.createLinearGradient(0, 0, WORLD.width, 0);
    shoulder.addColorStop(0, "#0a141d");
    shoulder.addColorStop(0.14, "#12232e");
    shoulder.addColorStop(0.15, "#172734");
    shoulder.addColorStop(0.85, "#172734");
    shoulder.addColorStop(0.86, "#12232e");
    shoulder.addColorStop(1, "#0a141d");
    ctx.fillStyle = shoulder;
    ctx.fillRect(0, 250, WORLD.width, WORLD.height - 250);

    const road = ctx.createLinearGradient(ROAD.left, 0, ROAD.right, 0);
    road.addColorStop(0, "#111b24");
    road.addColorStop(0.5, "#18232c");
    road.addColorStop(1, "#111b24");
    ctx.fillStyle = road;
    ctx.fillRect(ROAD.left, 0, ROAD.right - ROAD.left, WORLD.height);

    ctx.fillStyle = "#2e4b58";
    ctx.fillRect(ROAD.left - 4, 0, 4, WORLD.height);
    ctx.fillRect(ROAD.right, 0, 4, WORLD.height);
    ctx.fillStyle = "rgba(55, 222, 255, 0.44)";
    ctx.fillRect(ROAD.left - 2, 0, 1, WORLD.height);
    ctx.fillRect(ROAD.right + 1, 0, 1, WORLD.height);

    for (let lane = 1; lane < ROAD.lanes; lane += 1) {
      const x = ROAD.left + LANE_WIDTH * lane;
      for (let y = -120 + roadOffset; y < WORLD.height + 120; y += 120) {
        const gradient = ctx.createLinearGradient(0, y, 0, y + 58);
        gradient.addColorStop(0, "rgba(202, 229, 235, 0.12)");
        gradient.addColorStop(0.5, "rgba(220, 244, 248, 0.72)");
        gradient.addColorStop(1, "rgba(202, 229, 235, 0.12)");
        ctx.fillStyle = gradient;
        ctx.fillRect(x - 1.5, y, 3, 58);
      }
    }

    for (let y = -40 + (roadOffset * 1.15) % 76; y < WORLD.height + 40; y += 76) {
      drawRoadLight(ROAD.left - 16, y);
      drawRoadLight(ROAD.right + 16, y);
    }
  }

  function drawRoadLight(x, y) {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, 14);
    glow.addColorStop(0, "rgba(76, 225, 255, 0.65)");
    glow.addColorStop(1, "rgba(76, 225, 255, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(x - 14, y - 14, 28, 28);
    ctx.fillStyle = "#8bf2ff";
    ctx.fillRect(x - 1, y - 2, 2, 4);
  }

  function drawPlayer() {
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(player.tilt);
    drawCar(0, 0, player.width, player.height, "#32d5ff", true);
    ctx.restore();
  }

  function drawObstacles() {
    for (const obstacle of obstacles) {
      ctx.save();
      ctx.translate(obstacle.x, obstacle.y);
      drawCar(0, 0, obstacle.width, obstacle.height, obstacle.color, false, obstacle.type);
      ctx.restore();
    }
  }

  function drawCollectibles() {
    for (const collectible of collectibles) {
      ctx.save();
      ctx.translate(collectible.x, collectible.y);
      const hover = Math.sin(collectible.rotation * 2) * 3;
      ctx.translate(0, hover);
      drawFuelCan(collectible.rotation);
      ctx.restore();
    }
  }

  function drawFuelCan(rotation) {
    const pulse = 0.85 + Math.sin(rotation * 2) * 0.12;
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 38);
    glow.addColorStop(0, `rgba(85, 234, 255, ${0.3 * pulse})`);
    glow.addColorStop(1, "rgba(85, 234, 255, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(-40, -40, 80, 80);

    ctx.shadowColor = "#55eaff";
    ctx.shadowBlur = 16 * pulse;
    ctx.fillStyle = "#163e48";
    ctx.strokeStyle = "#64f0ff";
    ctx.lineWidth = 2;
    roundedRect(-18, -23, 36, 46, 6);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.fillStyle = "#55eaff";
    roundedRect(-8, -28, 16, 7, 2);
    ctx.fill();
    ctx.fillStyle = "#071820";
    roundedRect(-4, -26, 8, 4, 1);
    ctx.fill();

    ctx.strokeStyle = "#ffd166";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(-5, -1);
    ctx.lineTo(2, -1);
    ctx.lineTo(-2, 11);
    ctx.lineTo(8, -4);
    ctx.lineTo(1, -4);
    ctx.closePath();
    ctx.stroke();
  }

  function drawCar(x, y, width, height, color, isPlayer, type = "car") {
    ctx.save();
    ctx.translate(x, y);

    if (isPlayer) {
      const tailGlow = ctx.createLinearGradient(0, height * 0.25, 0, height * 0.85);
      tailGlow.addColorStop(0, "rgba(48, 211, 255, 0.35)");
      tailGlow.addColorStop(1, "rgba(48, 211, 255, 0)");
      ctx.fillStyle = tailGlow;
      ctx.beginPath();
      ctx.moveTo(-width * 0.3, height * 0.3);
      ctx.lineTo(width * 0.3, height * 0.3);
      ctx.lineTo(width * 0.46, height * 0.95);
      ctx.lineTo(-width * 0.46, height * 0.95);
      ctx.closePath();
      ctx.fill();
    }

    ctx.shadowColor = isPlayer ? "rgba(48, 211, 255, 0.7)" : "rgba(0, 0, 0, 0.5)";
    ctx.shadowBlur = isPlayer ? 18 : 10;
    ctx.fillStyle = color;
    roundedRect(-width / 2, -height / 2, width, height, type === "truck" ? 8 : 14);
    ctx.fill();
    ctx.shadowBlur = 0;

    const bodyGradient = ctx.createLinearGradient(-width / 2, 0, width / 2, 0);
    bodyGradient.addColorStop(0, "rgba(0, 0, 0, 0.34)");
    bodyGradient.addColorStop(0.25, "rgba(255, 255, 255, 0.08)");
    bodyGradient.addColorStop(0.72, "rgba(255, 255, 255, 0.12)");
    bodyGradient.addColorStop(1, "rgba(0, 0, 0, 0.28)");
    ctx.fillStyle = bodyGradient;
    roundedRect(-width / 2 + 3, -height / 2 + 3, width - 6, height - 6, 11);
    ctx.fill();

    if (type === "truck") {
      ctx.fillStyle = "#10212d";
      roundedRect(-width * 0.37, -height * 0.38, width * 0.74, height * 0.2, 4);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.12)";
      ctx.strokeRect(-width * 0.35, -height * 0.08, width * 0.7, height * 0.34);
    } else {
      ctx.fillStyle = "#102331";
      ctx.beginPath();
      ctx.moveTo(-width * 0.31, -height * 0.2);
      ctx.lineTo(-width * 0.22, -height * 0.36);
      ctx.lineTo(width * 0.22, -height * 0.36);
      ctx.lineTo(width * 0.31, -height * 0.2);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#152b38";
      ctx.beginPath();
      ctx.moveTo(-width * 0.31, height * 0.06);
      ctx.lineTo(width * 0.31, height * 0.06);
      ctx.lineTo(width * 0.23, height * 0.28);
      ctx.lineTo(-width * 0.23, height * 0.28);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = isPlayer ? "#ff355d" : "#ffb33b";
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = 8;
    ctx.fillRect(-width * 0.35, height * 0.34, width * 0.16, 5);
    ctx.fillRect(width * 0.19, height * 0.34, width * 0.16, 5);
    ctx.shadowBlur = 0;

    ctx.fillStyle = "#071017";
    ctx.fillRect(-width * 0.56, -height * 0.25, width * 0.1, height * 0.2);
    ctx.fillRect(width * 0.46, -height * 0.25, width * 0.1, height * 0.2);
    ctx.fillRect(-width * 0.56, height * 0.18, width * 0.1, height * 0.2);
    ctx.fillRect(width * 0.46, height * 0.18, width * 0.1, height * 0.2);

    if (isPlayer) {
      ctx.fillStyle = "rgba(205, 252, 255, 0.92)";
      ctx.fillRect(-1, -height * 0.43, 2, height * 0.72);
    }
    ctx.restore();
  }

  function roundedRect(x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
  }

  function drawParticles() {
    for (const particle of particles) {
      ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife);
      ctx.fillStyle = particle.color;
      ctx.shadowColor = particle.color;
      ctx.shadowBlur = 8;
      ctx.fillRect(
        particle.x - particle.size / 2,
        particle.y - particle.size / 2,
        particle.size,
        particle.size,
      );
    }
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
  }

  function drawScorePopups() {
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "700 18px 'Chakra Petch', sans-serif";
    for (const popup of scorePopups) {
      ctx.globalAlpha = Math.max(0, popup.life / popup.maxLife);
      ctx.fillStyle = "#8df5ff";
      ctx.shadowColor = "#2adcf5";
      ctx.shadowBlur = 12;
      ctx.fillText(popup.text, popup.x, popup.y);
    }
    ctx.restore();
  }

  function toggleSound() {
    soundOn = !soundOn;
    soundButton.classList.toggle("is-on", soundOn);
    soundButton.setAttribute("aria-label", soundOn ? "사운드 끄기" : "사운드 켜기");
    if (soundOn) {
      ensureAudio();
      playTone(520, 0.08, "sine", 0.035);
    }
  }

  function ensureAudio() {
    if (!audioContext) {
      audioContext = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioContext.state === "suspended") audioContext.resume();
  }

  function playTone(frequency, duration, type, volume) {
    if (!soundOn) return;
    ensureAudio();
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, audioContext.currentTime);
    gain.gain.setValueAtTime(volume, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + duration);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start();
    oscillator.stop(audioContext.currentTime + duration);
  }

  function playCrash() {
    if (!soundOn) return;
    ensureAudio();
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = "sawtooth";
    oscillator.frequency.setValueAtTime(160, audioContext.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(38, audioContext.currentTime + 0.42);
    gain.gain.setValueAtTime(0.08, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + 0.45);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start();
    oscillator.stop(audioContext.currentTime + 0.45);
  }

  function playCollectSound() {
    if (!soundOn) return;
    playTone(620, 0.08, "sine", 0.045);
    window.setTimeout(() => playTone(880, 0.11, "sine", 0.04), 55);
  }

  function handleKeydown(event) {
    if (event.key === "ArrowLeft" || event.key.toLowerCase() === "a") {
      event.preventDefault();
      movePlayer(-1);
    } else if (event.key === "ArrowRight" || event.key.toLowerCase() === "d") {
      event.preventDefault();
      movePlayer(1);
    } else if (event.code === "Space" || event.key === "Enter") {
      event.preventDefault();
      if (state !== "playing") startGame();
    }
  }

  function bindMoveButton(button, direction) {
    button.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      movePlayer(direction);
    });
  }

  stage.addEventListener("pointerdown", (event) => {
    if (state !== "playing" || event.target.closest("button")) return;
    const rect = stage.getBoundingClientRect();
    movePlayer(event.clientX < rect.left + rect.width / 2 ? -1 : 1);
  });

  startButton.addEventListener("click", startGame);
  restartButton.addEventListener("click", startGame);
  soundButton.addEventListener("click", toggleSound);
  window.addEventListener("keydown", handleKeydown);
  window.addEventListener("resize", resizeCanvas);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state === "playing") lastTime = performance.now();
  });
  bindMoveButton(leftButton, -1);
  bindMoveButton(rightButton, 1);

  window.__neonDrive = {
    getState: () => ({
      state,
      score: Math.floor(score),
      lane: player.lane,
      obstacles: obstacles.length,
      collectibles: collectibles.length,
      fuelCollected,
      speedMultiplier: getSpeedMultiplier(),
    }),
    start: startGame,
    end: endGame,
    spawnFuel: (lane = player.lane, y = player.y) => spawnFuel(lane, y),
    step: (dt = 0) => update(dt),
    getSpeedMultiplier,
  };

  resizeCanvas();
})();
