# AdScreen — ระบบเซิร์ฟเวอร์จัดการหน้าจอโฆษณาระยะไกล (Web Digital Signage)

ระบบเซิร์ฟเวอร์สำหรับ **ควบคุมและซิงค์หน้าจอโฆษณาระยะไกลให้แสดงผลเหมือนกันพร้อมกันทุกเครื่อง** ผ่านเว็บเบราว์เซอร์ รองรับทั้ง **คอมพิวเตอร์ (Windows/Mac/Linux)** และ **iPad** พร้อมใช้งานบน **Ubuntu 24.04 LTS VPS (Docker)**

---

## ความสามารถหลัก

- **ซิงค์ทุกจอแบบ Real-Time (WebSocket + Server Clock Sync)** — ทุกหน้าจอที่อยู่คนละสาขาจะเปลี่ยนสไลด์และเล่นวิดีโอที่วินาทีเดียวกันพร้อมกัน
- **หน้า Admin ภาษาไทย รองรับทั้งคอมและ iPad**
  - อัปโหลดรูปภาพ (`JPG, PNG, WEBP, GIF`) และวิดีโอ (`MP4, WEBM, MOV`) พร้อมแถบสถานะอัปโหลดและตรวจจับความยาววิดีโออัตโนมัติ
  - สร้าง **ป้ายข้อความประกาศด่วน** (6 ธีมสี) และ **หน้าเว็บฝัง (URL)** ได้ทันทีจากคอมหรือ iPad
  - จัดลำดับคิว, แก้เวลาฉายต่อสไลด์, กด **ฉายทันที** เพื่อสลับทุกจอพร้อมกัน, สั่งหยุดชั่วคราว/ข้าม/บังคับซิงค์/รีเฟรชทุกจอ
  - แยก **กลุ่มหน้าจอ (Display Groups)** ได้ (ค่าเริ่มต้น `default` = ทุกจอแสดงเหมือนกันทั้งหมด)
  - แสดงสถานะหน้าจอ **ออนไลน์ / ออฟไลน์แบบ Real-Time** พร้อมตั้งชื่อแต่ละจอและย้ายกลุ่มหน้าจอระยะไกลได้
  - มี **ข้อความตัววิ่งด้านล่างจอ (Ticker)** และ **นาฬิกามุมจอ** เปิด-ปิดได้ทันที
- **หน้า Player (`/screen`) ออกแบบเฉพาะสำหรับคอมและ iPad**
  - รองรับ iPad Safari เต็มรูปแบบ (`playsinline` + `muted` Autoplay, PWA Add to Home Screen, Wake Lock กันจอดับ)
  - มีโหมด **Offline Fallback + Service Worker Cache** — หากเน็ตที่สาขาหลุด จอจะยังคงวนเล่นโฆษณาต่อไม่ดับ และซิงค์กลับทันทีเมื่อเน็ตกลับมา
- **ปลอดภัยพร้อมใช้งานจริงในองค์กร**
  - ระบบ Login สำหรับ Admin (scrypt hash + HTTP-only signed cookie + Rate Limit กันเดารหัส)
  - ตั้ง **Screen Access Key** เพื่อป้องกันคนนอกเปิดดูหน้าจอได้
  - รองรับ **HTTPS อัตโนมัติ (Let's Encrypt)** ผ่าน Caddy Reverse Proxy

---

## สเปก Ubuntu 24.04 VPS ที่แนะนำ

| ขนาดการใช้งาน | CPU | RAM | พื้นที่เก็บข้อมูล (SSD) |
| :--- | :---: | :---: | :---: |
| 1–30 หน้าจอ | 1–2 vCPU | 2 GB | 40 GB+ |
| 30–100+ หน้าจอ (วิดีโอ HD หลายไฟล์) | 2–4 vCPU | 4 GB | 80–160 GB+ |

> **เคล็ดลับ:** แนะนำให้ชี้โดเมนย่อย (เช่น `ads.yourcompany.com`) แบบ A Record มายัง IP ของ VPS เพื่อเปิด **HTTPS อัตโนมัติ** ซึ่งช่วยให้ฟีเจอร์ Wake Lock (กันจอดับ) และ PWA บน iPad ทำงานได้สมบูรณ์ที่สุด

---

## วิธีติดตั้งบน Ubuntu 24.04 VPS (3 ขั้นตอน)

### 1. อัปโหลดโฟลเดอร์โปรเจกต์ขึ้น VPS
จากเครื่อง Windows PowerShell:
```powershell
scp -r "C:\Users\admin\.gemini\antigravity\scratch\ad-signage-server" root@<VPS_IP>:/opt/ad-signage-server
```

### 2. SSH เข้า VPS แล้วรันสคริปต์ติดตั้งอัตโนมัติ
```bash
ssh root@<VPS_IP>
cd /opt/ad-signage-server
sudo bash deploy-ubuntu.sh
```
สคริปต์จะดำเนินการให้ครบอัตโนมัติ:
- ติดตั้ง Docker Engine และ Docker Compose Plugin
- เปิด Firewall (UFW) พอร์ต `22`, `80`, `443`
- ถามค่าโดเมน (หรือใช้ IP), ชื่อผู้ใช้/รหัสผ่านผู้ดูแล และสร้างไฟล์ `.env`
- Build และรันคอนเทนเนอร์ทันที

### 3. เปิดใช้งาน
- **หน้าผู้ดูแล (เปิดจากคอมหรือ iPad):** `https://ads.yourcompany.com/admin` (หรือ `http://<VPS_IP>/admin`)
- **หน้าจอฉายโฆษณา:** `https://ads.yourcompany.com/screen` (คัดลอกลิงก์ได้จากหน้า Admin)

---

## วิธีตั้งค่าหน้าจอปลายทาง (ให้เปิดฉายตลอดเวลา)

### บน iPad
1. เปิดลิงก์หน้าจอ (`/screen`) ด้วยแอป **Safari**
2. แตะปุ่ม **แชร์ (Share)** → เลือก **เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)** เพื่อซ่อนแถบ Safari ให้เต็มจอ 100%
3. ไปที่ **การตั้งค่า (Settings) → จอภาพและความสว่าง → ล็อกอัตโนมัติ → ไม่เลย (Never)**
4. เปิดแอป **AdScreen** จากหน้าจอโฮม แล้วเปิด **การช่วยการเข้าถึง → การเข้าถึงแบบกำหนดเอง (Guided Access)** กดปุ่มข้าง/โฮม 3 ครั้ง เพื่อล็อกหน้าจอไม่ให้มีคนกดออก
5. หากต้องการเปิดเสียงหรือเปลี่ยนชื่อจอ ให้แตะ 1 ครั้งที่กลางจอ แถบควบคุมจะโผล่ขึ้นมา 4.5 วินาทีแล้วซ่อนอัตโนมัติ

### บนคอมพิวเตอร์ (Windows / Mac)
- เปิดลิงก์ `/screen` ใน **Chrome / Edge** แล้วกด `F11` (หรือแตะกลางจอแล้วกด "เต็มจอ")
- หากต้องการเปิดอัตโนมัติเต็มจอ (Kiosk Mode) บน Windows ให้สร้าง Shortcut ด้วยคำสั่ง:
  ```bat
  "C:\Program Files\Google\Chrome\Application\chrome.exe" --kiosk --autoplay-policy=no-user-gesture-required "https://ads.yourcompany.com/screen"
  ```

---

## วิธีทดสอบบนเครื่อง Windows นี้ก่อนขึ้น VPS (ด้วย Docker Desktop)

1. เปิดโปรแกรม **Docker Desktop** บน Windows รอจนสถานะพร้อมทำงาน
2. เปิด PowerShell แล้วรัน:
   ```powershell
   cd "C:\Users\admin\.gemini\antigravity\scratch\ad-signage-server"
   Copy-Item .env.example .env
   docker compose up -d --build
   ```
   *(ถ้าพอร์ต 80 บน Windows ถูกใช้งานอยู่ ให้แก้ `HTTP_PORT=8080` ในไฟล์ `.env` แล้วเข้าผ่าน `http://localhost:8080`)*
3. เปิดเบราว์เซอร์ไปที่ `http://localhost/admin` (รหัสผ่านเริ่มต้นอยู่ในไฟล์ `.env`) และเปิดอีกแท็บไปที่ `http://localhost/screen` เพื่อดูการซิงค์แบบ Real-Time ได้เลย!

---

## การสำรองข้อมูลอัตโนมัติบน VPS

ตั้ง Cron ให้สำรองข้อมูล (`data/`, `uploads/`, `.env`) ทุกวันเวลาตี 3:
```bash
sudo crontab -e
```
เพิ่มบรรทัดนี้:
```cron
0 3 * * * /opt/ad-signage-server/backup.sh >> /var/log/ad-signage-backup.log 2>&1
```
