import cluster from 'cluster';
import os from 'os';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const numCPUs = os.cpus().length;

if (cluster.isPrimary) {
  console.log(`🚀 Master process ${process.pid} is running`);
  console.log(`⚡ Starting ${numCPUs} workers...`);

  // Fork workers
  for (let i = 0; i < numCPUs; i++) {
    cluster.fork();
  }

  cluster.on('exit', (worker, code, signal) => {
    console.log(`💀 Worker ${worker.process.pid} died`);
    console.log(`🔄 Starting new worker...`);
    cluster.fork();
  });

  // Show stats every 5 seconds
  setInterval(() => {
    const workers = Object.keys(cluster.workers).length;
    console.log(`📊 Active workers: ${workers}/${numCPUs}`);
  }, 5000);

} else {
  // Workers share the TCP connection
  import('./server.js');
  console.log(`👷 Worker ${process.pid} started`);
}