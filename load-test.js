import autocannon from 'autocannon' ;

const tests = [
  {
    name: 'Warm-up Test',
    url: 'http://localhost/api/health',
    connections: 100,
    duration: 5
  },
  {
    name: 'Light Load - 500 connections',
    url: 'http://localhost/api/users',
    connections: 500,
    duration: 10
  },
  {
    name: 'Medium Load - 1000 connections',
    url: 'http://localhost/api/users',
    connections: 1000,
    duration: 30
  },
  {
    name: 'Heavy Load - 2000 connections',
    url: 'http://localhost/api/users',
    connections: 2000,
    duration: 30
  },
  {
    name: 'Stress Test - 5000 connections',
    url: 'http://localhost/api/users',
    connections: 5000,
    duration: 60
  }
];

async function runTests() {
  console.log('🚀 Starting Load Tests...\n');
  
  for (const test of tests) {
    console.log(`\n${'='.repeat(60)}`);
    console.log(`📊 ${test.name}`);
    console.log(`   URL: ${test.url}`);
    console.log(`   Connections: ${test.connections}`);
    console.log(`   Duration: ${test.duration}s`);
    console.log(`${'='.repeat(60)}\n`);
    
    const result = await autocannon({
      url: test.url,
      connections: test.connections,
      duration: test.duration,
      pipelining: 10
    });
    
    console.log('\n📈 Results:');
    console.log(`   Requests: ${result.requests.total}`);
    console.log(`   Throughput: ${(result.throughput.total / 1024 / 1024).toFixed(2)} MB`);
    console.log(`   Latency Avg: ${result.latency.mean.toFixed(2)} ms`);
    console.log(`   Req/Sec Avg: ${result.requests.average.toFixed(2)}`);
    console.log(`   Errors: ${result.errors}`);
    console.log(`   Timeouts: ${result.timeouts}`);
    
    // รอ 5 วินาทีก่อนเริ่มทดสอบต่อไป
    console.log('\n⏳ Waiting 5 seconds before next test...\n');
    await new Promise(resolve => setTimeout(resolve, 5000));
  }
  
  console.log('\n✅ All tests completed!\n');
}

runTests().catch(console.error);