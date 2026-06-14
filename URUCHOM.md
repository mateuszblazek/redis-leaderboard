# Jak uruchomić

## Wymagania
- [Node.js](https://nodejs.org) (wersja 18+)
- Redis

## Krok 1 – Zainstaluj Redis

**Windows** (w PowerShell / terminalu):
```
winget install Redis.Redis
```
Następnie uruchom Redis (w osobnym terminalu):
```
"C:\Program Files\Redis\redis-server.exe"
```

**Mac:**
```
brew install redis
redis-server
```

**Linux:**
```
sudo apt install redis-server
sudo service redis start
```

## Krok 2 – Zainstaluj zależności Node.js

W folderze projektu:
```
npm install
```

## Krok 3 – Uruchom aplikację

```
npm start
```

Otwórz przeglądarkę: **http://localhost:3000**
