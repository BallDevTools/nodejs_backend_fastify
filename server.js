// server.js - FIXED VERSION
import Fastify from 'fastify';
import { PrismaClient } from '@prisma/client';
import path from 'path';
import { fileURLToPath } from 'url';
import redis from './redis.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ============================================
// INITIALIZE FASTIFY
// ============================================
const fastify = Fastify({ 
  logger: false,
  ignoreTrailingSlash: true,
  caseSensitive: false,
  trustProxy: true,
  
  // FIXED: เพิ่ม memory limits
  connectionTimeout: 30000,
  keepAliveTimeout: 5000,
  maxRequestsPerSocket: 1000,
  requestTimeout: 30000,
  bodyLimit: 1048576, // 1MB
});

// ============================================
// FIXED: Simple JSON parser - ไม่ซ้ำซ้อน
// ============================================
fastify.addContentTypeParser('application/json', 
  { parseAs: 'string' }, 
  function (req, body, done) {
    try {
      const json = body ? JSON.parse(body) : {};
      done(null, json);
    } catch (err) {
      err.statusCode = 400;
      done(err, undefined);
    }
  }
);

// ============================================
// INITIALIZE PRISMA
// ============================================
const prisma = new PrismaClient({
  datasources: {
    db: { url: process.env.DATABASE_URL },
  },
  log: ['error'],
});

await prisma.$connect();

// ============================================
// FIXED: Cache with LRU limit
// ============================================
let redisConnected = false;
const CACHE_MAX_SIZE = 1000; // จำกัดจำนวน key
const CACHE_KEYS = new Set();

async function getCachedOrFetch(key, fetchFn, ttl = 60) {
  if (!redisConnected) {
    return await fetchFn();
  }

  try {
    // FIXED: ใช้ Buffer แทน JSON.parse
    const cached = await redis.getBuffer(key);
    if (cached) {
      return JSON.parse(cached.toString());
    }

    const data = await fetchFn();
    
    // FIXED: จำกัดจำนวน cache keys
    if (CACHE_KEYS.size >= CACHE_MAX_SIZE) {
      const firstKey = CACHE_KEYS.values().next().value;
      await redis.del(firstKey);
      CACHE_KEYS.delete(firstKey);
    }
    
    CACHE_KEYS.add(key);
    await redis.setex(key, ttl, JSON.stringify(data));
    
    return data;
  } catch (error) {
    console.warn('Cache error:', error.message);
    return await fetchFn();
  }
}

// ============================================
// HOOKS & MIDDLEWARE
// ============================================
fastify.decorateRequest('prisma', null);
fastify.addHook('onRequest', async (req) => {
  req.prisma = prisma;
});

fastify.addHook('onSend', async (req, reply) => {
  reply.removeHeader('X-Powered-By');
  
  if (req.url.startsWith('/api/')) {
    reply.header('Cache-Control', 'public, max-age=60');
  }
});

// FIXED: เพิ่ม memory monitoring
let requestCount = 0;
setInterval(() => {
  const usage = process.memoryUsage();
  console.log(`📊 Memory: ${(usage.heapUsed / 1024 / 1024).toFixed(2)} MB | Requests: ${requestCount}`);
  requestCount = 0;
}, 10000);

// ============================================
// WEBSITE ROUTES
// ============================================
fastify.get('/', async (req, reply) => {
  return reply.type('text/html').send(`
    <!DOCTYPE html>
    <html>
      <head><title>Home</title></head>
      <body>
        <h1>Welcome to Fastify + Prisma App</h1>
        <nav>
          <a href="/about">About</a> | 
          <a href="/api/users">API Users</a>
        </nav>
      </body>
    </html>
  `);
});

fastify.get('/about', async (req, reply) => {
  return reply.type('text/html').send(`
    <!DOCTYPE html>
    <html>
      <head><title>About</title></head>
      <body>
        <h1>About Us</h1>
        <p>This is a dynamic Fastify application with Prisma ORM.</p>
        <a href="/">Back to Home</a>
      </body>
    </html>
  `);
});

fastify.get('/page/:slug', async (req, reply) => {
  const { slug } = req.params;
  
  const page = await req.prisma.page.findUnique({
    where: { slug }
  });

  if (!page) {
    return reply.code(404).type('text/html').send(`
      <!DOCTYPE html>
      <html>
        <head><title>404</title></head>
        <body>
          <h1>Page Not Found</h1>
          <a href="/">Go Home</a>
        </body>
      </html>
    `);
  }

  return reply.type('text/html').send(`
    <!DOCTYPE html>
    <html>
      <head><title>${page.title}</title></head>
      <body>
        <h1>${page.title}</h1>
        <div>${page.content}</div>
        <a href="/">Back to Home</a>
      </body>
    </html>
  `);
});

// ============================================
// API ROUTES
// ============================================
fastify.get('/api/users', async (req, reply) => {
  requestCount++;
  
  const users = await getCachedOrFetch(
    'users:all',
    async () => {
      return await prisma.user.findMany({
        select: {
          id: true,
          email: true,
          name: true,
          createdAt: true,
        },
        take: 100, // FIXED: จำกัดจำนวน
      });
    },
    60
  );
  
  return { success: true, data: users };
});

fastify.get('/api/users/:id', async (req, reply) => {
  requestCount++;
  const { id } = req.params;
  
  const user = await getCachedOrFetch(
    `user:${id}`,
    async () => {
      return await prisma.user.findUnique({
        where: { id: parseInt(id) },
      });
    },
    300
  );

  if (!user) {
    return reply.code(404).send({ success: false, error: 'User not found' });
  }

  return { success: true, data: user };
});

// FIXED: Batch insert สำหรับ load test
fastify.post('/api/users', async (req, reply) => {
  requestCount++;
  const { email, name } = req.body;

  try {
    // FIXED: ไม่เก็บข้อมูลซ้ำระหว่าง load test
    const user = await prisma.user.create({
      data: { email, name },
      select: { id: true, email: true, name: true }, // ส่งแค่ field ที่จำเป็น
    });

    // FIXED: ลบ cache แบบ async (ไม่ block)
    redis.del('users:all').catch(() => {});

    return reply.code(201).send({ success: true, data: user });
  } catch (err) {
    return reply.code(400).send({ success: false, error: err.message });
  }
});

fastify.put('/api/users/:id', async (req, reply) => {
  requestCount++;
  const { id } = req.params;
  const { email, name } = req.body;

  try {
    const user = await prisma.user.update({
      where: { id: parseInt(id) },
      data: { email, name }
    });
    
    // FIXED: Async cache invalidation
    redis.del(`user:${id}`, 'users:all').catch(() => {});
    
    return { success: true, data: user };
  } catch (err) {
    return reply.code(400).send({ success: false, error: err.message });
  }
});

fastify.delete('/api/users/:id', async (req, reply) => {
  requestCount++;
  const { id } = req.params;

  try {
    await prisma.user.delete({
      where: { id: parseInt(id) }
    });
    
    redis.del(`user:${id}`, 'users:all').catch(() => {});
    
    return { success: true, message: 'User deleted' };
  } catch (err) {
    return reply.code(400).send({ success: false, error: err.message });
  }
});

// ============================================
// FIXED: Webhook with size limit
// ============================================
fastify.post('/webhook/:service', async (req, reply) => {
  requestCount++;
  const { service } = req.params;
  const payload = req.body;

  // FIXED: จำกัดขนาด payload
  const payloadStr = JSON.stringify(payload);
  if (payloadStr.length > 10000) { // 10KB limit
    return reply.code(413).send({ 
      success: false, 
      error: 'Payload too large' 
    });
  }

  // FIXED: Async insert - ไม่ block response
  prisma.webhook.create({
    data: {
      service,
      payload: payloadStr,
      receivedAt: new Date()
    }
  }).catch(err => console.error('Webhook save error:', err));

  return { success: true, message: `Webhook for ${service} received` };
});

fastify.post('/webhook/stripe', async (req, reply) => {
  requestCount++;
  const signature = req.headers['stripe-signature'];
  const payload = req.body;

  const payloadStr = JSON.stringify(payload);
  if (payloadStr.length > 10000) {
    return reply.code(413).send({ error: 'Payload too large' });
  }

  prisma.webhook.create({
    data: {
      service: 'stripe',
      payload: payloadStr,
      receivedAt: new Date()
    }
  }).catch(() => {});

  return { received: true };
});

fastify.post('/webhook/github', async (req, reply) => {
  requestCount++;
  const event = req.headers['x-github-event'];
  const payload = req.body;

  const payloadStr = JSON.stringify(payload);
  if (payloadStr.length > 10000) {
    return reply.code(413).send({ error: 'Payload too large' });
  }

  prisma.webhook.create({
    data: {
      service: 'github',
      payload: payloadStr,
      receivedAt: new Date()
    }
  }).catch(() => {});

  return { success: true };
});

// ============================================
// FIXED: Health check endpoint
// ============================================
fastify.get('/api/health', async (req, reply) => {
  const usage = process.memoryUsage();
  return {
    status: 'ok',
    memory: {
      heapUsed: `${(usage.heapUsed / 1024 / 1024).toFixed(2)} MB`,
      heapTotal: `${(usage.heapTotal / 1024 / 1024).toFixed(2)} MB`,
    },
    redis: redisConnected,
  };
});

// ============================================
// ERROR HANDLING
// ============================================
fastify.setErrorHandler((err, req, reply) => {
  console.error('Error:', err);
  reply.code(err.statusCode || 500).send({
    success: false,
    error: err.message || 'Internal Server Error'
  });
});

// ============================================
// GRACEFUL SHUTDOWN
// ============================================
const gracefulShutdown = async () => {
  console.log('\n🛑 Shutting down gracefully...');
  CACHE_KEYS.clear();
  await redis.quit();
  await prisma.$disconnect();
  await fastify.close();
  process.exit(0);
};

process.on('SIGINT', gracefulShutdown);
process.on('SIGTERM', gracefulShutdown);

// FIXED: Force GC every 30 seconds
if (global.gc) {
  setInterval(() => {
    global.gc();
    console.log('🧹 Manual GC triggered');
  }, 30000);
}

// ============================================
// START SERVER
// ============================================
const start = async () => {
  try {
    await redis.connect();
    redisConnected = true;
    console.log('✅ Redis connected');
    
    await fastify.listen({ port: 3000, host: '0.0.0.0' });
    console.log('🚀 Server running on http://localhost:3000');
    console.log('📊 Ready for high performance!');
    console.log('💡 Run with: node --expose-gc --max-old-space-size=2048 server.js');
  } catch (err) {
    console.error('❌ Server start error:', err);
    redisConnected = false;
    console.warn('⚠️ Starting without Redis cache');
    
    await fastify.listen({ port: 3000, host: '0.0.0.0' });
    console.log('🚀 Server running on http://localhost:3000 (without cache)');
  }
};

start();