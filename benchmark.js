import autocannon  from 'autocannon';
import fs  from 'fs';

async function benchmark() {
  console.log('🔥 Running Benchmark: 1000 Connections for 30 seconds\n');
  
  const instance = autocannon({
    url: 'http://localhost/api/users',
    connections: 1000,
    duration: 30,
    pipelining: 10,
    timeout: 10
  });
  
  // แสดง progress
  autocannon.track(instance, { renderProgressBar: true });
  
  const result = await instance;
  
  // แสดงผลลัพธ์
  console.log('\n' + '='.repeat(60));
  console.log('📈 BENCHMARK RESULTS');
  console.log('='.repeat(60));
  console.log(autocannon.printResult(result));
  
  // บันทึกผลลัพธ์
  const timestamp = new Date().toISOString().replace(/:/g, '-');
  const filename = `benchmark-${timestamp}.json`;
  
  fs.writeFileSync(
    filename,
    JSON.stringify({
      timestamp: new Date().toISOString(),
      config: {
        url: 'http://localhost/api/users',
        connections: 1000,
        duration: 30
      },
      results: {
        requests: result.requests,
        throughput: result.throughput,
        latency: result.latency,
        errors: result.errors,
        timeouts: result.timeouts,
        non2xx: result.non2xx
      }
    }, null, 2)
  );
  
  console.log(`\n💾 Results saved to: ${filename}\n`);
  
  // สรุปผล
  console.log('📊 Summary:');
  console.log(`   Total Requests: ${result.requests.total.toLocaleString()}`);
  console.log(`   Requests/sec: ${result.requests.average.toFixed(2)}`);
  console.log(`   Latency (avg): ${result.latency.mean.toFixed(2)} ms`);
  console.log(`   Latency (p99): ${result.latency.p99.toFixed(2)} ms`);
  console.log(`   Throughput: ${(result.throughput.total / 1024 / 1024).toFixed(2)} MB`);
  console.log(`   Errors: ${result.errors}`);
  console.log(`   Success Rate: ${((1 - result.errors / result.requests.total) * 100).toFixed(2)}%`);
  
  // ประเมินผล
  console.log('\n🎯 Performance Rating:');
  const avgLatency = result.latency.mean;
  if (avgLatency < 50) {
    console.log('   ⭐⭐⭐⭐⭐ Excellent! (<50ms)');
  } else if (avgLatency < 100) {
    console.log('   ⭐⭐⭐⭐ Very Good! (50-100ms)');
  } else if (avgLatency < 200) {
    console.log('   ⭐⭐⭐ Good (100-200ms)');
  } else if (avgLatency < 500) {
    console.log('   ⭐⭐ Fair (200-500ms)');
  } else {
    console.log('   ⭐ Needs Improvement (>500ms)');
  }
}

benchmark().catch(console.error);