'use strict';

const http = require('node:http');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const workouts = require('./workouts.json');

const publicFiles = new Set([
    '/index.html', '/css/style.css', '/js/storage.js', '/js/chart.js',
    '/js/router.js', '/js/script.js'
]);
const contentTypes = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };
const dayMs = 86400000;

function sendJson(response, status, data) {
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify(data));
}

// У календарі ISO тиждень 01 містить 4 січня. Межі обчислюємо в UTC.
function firstMonday(year) {
    const january4 = new Date(0);
    january4.setUTCFullYear(year, 0, 4);
    return january4.getTime() - (january4.getUTCDay() + 6) % 7 * dayMs;
}

function listWorkouts(response, query) {
    if (!query.has('week')) return sendJson(response, 200, workouts);
    const match = /^(\d{4})-W(\d{2})$/.exec(query.get('week'));
    if (match) {
        const year = Number(match[1]);
        const week = Number(match[2]);
        const start = firstMonday(year) + (week - 1) * 7 * dayMs;
        if (year > 0 && week > 0 && start < firstMonday(year + 1)) {
            const end = start + 7 * dayMs;
            const filtered = workouts.filter(workout => {
                const date = Date.parse(workout.date);
                return date >= start && date < end;
            });
            return sendJson(response, 200, filtered);
        }
    }
    sendJson(response, 400, { error: 'Вкажіть дійсний тиждень у форматі РРРР-WТТ, наприклад 2026-W49.' });
}

// Один сервер обслуговує і файли трекера, і журнал тренувань для fetch().
const server = http.createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    try {
        const url = new URL(request.url, 'http://localhost');
        const file = url.pathname === '/' ? '/index.html' : url.pathname;
        if (file !== '/api/workouts' && !publicFiles.has(file)) {
            return sendJson(response, 404, { error: 'Ресурс не знайдено.' });
        }
        if (request.method !== 'GET') {
            response.setHeader('Allow', 'GET');
            return sendJson(response, 405, { error: 'Для цього ресурсу використовуйте GET.' });
        }
        if (file === '/api/workouts') return listWorkouts(response, url.searchParams);
        const body = await readFile(path.join(__dirname, '..', file));
        response.writeHead(200, { 'Content-Type': contentTypes[path.extname(file)] + '; charset=utf-8' });
        response.end(body);
    } catch (error) {
        console.error('Помилка обробки запиту:', error.message);
        sendJson(response, 500, { error: 'Не вдалося виконати запит.' });
    }
});

server.listen(3000, '127.0.0.1', () => console.log('Трекер працює на http://localhost:3000'));
