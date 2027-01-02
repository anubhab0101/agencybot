# BisbBot — AWS Free Plan Deployment Guide (24×7, Zero Sleep)

Is guide se aap **AWS Free Plan (\$100–\$200 credits, 6 months free, zero accidental bill risk)** par apna poora BisbBot stack (**NestJS API + Baileys WhatsApp + Next.js Web + Redis + Nginx**) Mumbai (`ap-south-1`) region me deploy kar sakte ho.

## Step 1: AWS EC2 Instance Launch karo
1. AWS Console → **Region: Asia Pacific (Mumbai) `ap-south-1`** select karo.
2. **EC2 → Launch Instance**:
   - Name: `bisbbot-prod`
   - OS: **Ubuntu Server 24.04 LTS** (64-bit x86)
   - Instance type: **`t3.small`** (2 GB RAM — recommended for API + Web + Redis + Next.js build)
   - Key pair: Create new `.pem` key and download
   - Storage: **20 GB gp3** SSD
   - Security Group inbound rules allow karo:
     - `SSH (22)` → Your IP
     - `HTTP (80)` → `0.0.0.0/0`
     - `HTTPS (443)` → `0.0.0.0/0`
3. **Important:** `2 GB` swap add kar do taaki Next.js Docker build smoothly chale!

## Step 2: Server Setup (SSH ke baad)
```bash
# 2 GB swap (prevents OOM during Docker build)
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

# Install Docker + Compose plugin + Git
sudo apt update && sudo apt install -y docker.io docker-compose-v2 git
sudo usermod -aG docker $USER
newgrp docker
```

## Step 3: Repo Clone & Env Setup
```bash
git clone https://github.com/YOUR_USERNAME/agencybot.git
cd agencybot
cp .env.aws.example .env.aws
nano .env.aws
```
- `DATABASE_URL` me apna existing **TiDB Cloud** URL daal do (no DB migration needed).
- `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SOCKET_URL`, `API_BASE_URL`, `FRONTEND_URL`, `CORS_ORIGIN` me apna **domain** (ya temporary `http://YOUR_EC2_PUBLIC_IP`) daalo.
- Strong 32+ char secrets generate karne ke liye:
  ```bash
  openssl rand -base64 36
  ```

## Step 4: Launch BisbBot Stack (24×7)
```bash
docker compose -f docker-compose.aws.yml --env-file .env.aws up -d --build
docker compose -f docker-compose.aws.yml ps
```
Check health:
```bash
curl http://127.0.0.1/api/health
```
Dashboard open karo: `http://YOUR_EC2_PUBLIC_IP` (login + WhatsApp QR scan — Baileys session ab permanent Docker volume `bisbbot_sessions` me safe rahega!).

## Step 5: Free HTTPS (Domain attach karne ke baad)
Apne domain ka DNS `A` record EC2 Public IP par point karo, phir:
```bash
sudo apt install -y certbot
sudo certbot certonly --webroot -w /var/lib/docker/volumes/agencybot_bisbbot_certbot/_data -d app.yourdomain.com
```
Uske baad `deploy/nginx/bisbbot.conf` me `443 ssl` block enable karke:
```bash
docker compose -f docker-compose.aws.yml restart nginx
```

## Future Updates (git pull → rebuild)
```bash
cd ~/agencybot
git pull
docker compose -f docker-compose.aws.yml --env-file .env.aws up -d --build
```
*(WhatsApp sessions, uploads, aur Redis data Docker volumes me safe rahenge — restart/rebuild par logout nahi hoga!)*

## Cost After 6 Months
- `t3.small` (Mumbai) ≈ **\$15–\$18/mo** (ya Lightsail `2 GB` ≈ **\$10–\$12/mo**)
- Sirf 3–4 paid sellers (at ₹399/mo) me server cost recover ho jayegi.
