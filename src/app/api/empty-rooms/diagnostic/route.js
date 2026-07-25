import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/route';
import { CB_PROPERTIES, CB_ENV_KEY_MAP, getApiKey } from '@/services/cloudbeds';

const CB_BASE = 'https://api.cloudbeds.com/api/v1.3/';

function safeShape(value) {
  if (value === null || value === undefined) return 'null';
  if (Array.isArray(value)) {
    const sample = value.length > 0 ? safeShape(value[0]) : 'empty[]';
    return `array(${value.length})${sample !== 'object' ? ` of ${sample}` : ''}`;
  }
  if (typeof value === 'object') {
    const keys = Object.keys(value).slice(0, 40);
    const summary = {};
    for (const k of keys) {
      summary[k] = safeShape(value[k]);
    }
    if (Object.keys(value).length > 40) summary['...'] = `+${Object.keys(value).length - 40} more keys`;
    return summary;
  }
  return typeof value;
}

function extractSafeKeys(data, maxDepth = 2, currentDepth = 0) {
  if (currentDepth >= maxDepth || data === null || data === undefined) return safeShape(data);
  if (Array.isArray(data)) {
    return data.length > 0 ? extractSafeKeys(data[0], maxDepth, currentDepth + 1) : 'empty[]';
  }
  if (typeof data === 'object') {
    const keys = {};
    for (const k of Object.keys(data)) {
      if (['token', 'password', 'secret', 'apiKey', 'auth', 'key', 'bearer'].some(b => k.toLowerCase().includes(b))) {
        keys[k] = '***REDACTED***';
        continue;
      }
      if (['firstName', 'lastName', 'email', 'phone', 'guest', 'customer', 'name'].some(b => k.toLowerCase().includes(b))) {
        keys[k] = safeShape(data[k]);
        continue;
      }
      keys[k] = extractSafeKeys(data[k], maxDepth, currentDepth + 1);
    }
    const len = Object.keys(data).length;
    return { keyCount: len, keys };
  }
  return safeShape(data);
}

function extractListSample(data, maxItems = 3) {
  if (!data || !Array.isArray(data.data)) return {};
  const items = data.data.slice(0, maxItems);
  const sampleKeys = {};
  for (const item of items) {
    if (typeof item === 'object') {
      Object.keys(item).forEach(k => {
        if (!sampleKeys[k]) sampleKeys[k] = new Set();
        sampleKeys[k].add(typeof item[k]);
      });
    }
  }
  const result = {};
  for (const [k, types] of Object.entries(sampleKeys)) {
    result[k] = [...types].join(' | ');
  }
  return result;
}

async function testEndpoint(propId, apiKey, endpoint, params, label) {
  const url = new URL(`${CB_BASE}${endpoint}`);
  if (params) {
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    });
  }
  try {
    const resp = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(30000),
    });
    const body = await resp.json().catch(() => resp.statusText);

    const responseShape = resp.ok && typeof body === 'object' ? extractSafeKeys(body) : null;
    const listSample = resp.ok && typeof body === 'object' && body.data ? extractListSample(body) : null;

    return {
      endpoint: label,
      status: resp.status,
      ok: resp.ok,
      data: resp.ok
        ? {
            success: body.success,
            total: body.total,
            count: body.count,
            hasData: !!body.data,
            isArray: Array.isArray(body.data),
            itemCount: Array.isArray(body.data) ? body.data.length : (body.data ? 'object' : 0),
            responseShape,
            listSample,
            topLevelKeys: typeof body === 'object' ? Object.keys(body).slice(0, 30) : [],
          }
        : { error: body?.error || body, status: resp.status },
    };
  } catch (err) {
    return { endpoint: label, status: 0, ok: false, data: { error: err.message } };
  }
}

async function testReservationsTonight(propId, apiKey, todayStr) {
  const tomorrow = new Date(todayStr + 'T00:00:00');
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = tomorrow.toLocaleDateString('en-CA');
  try {
    const url = new URL(`${CB_BASE}getReservations`);
    url.searchParams.set('propertyID', propId);
    url.searchParams.set('checkInTo', todayStr);
    url.searchParams.set('checkOutFrom', tomorrowStr);
    url.searchParams.set('pageSize', '100');
    url.searchParams.set('pageNumber', '1');

    const resp = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(30000),
    });
    const body = await resp.json().catch(() => resp.statusText);

    return {
      endpoint: 'getReservations (tonight)',
      status: resp.status,
      ok: resp.ok,
      data: resp.ok
        ? {
            success: body.success,
            total: body.total,
            count: body.count,
            itemCount: Array.isArray(body.data) ? body.data.length : 0,
            listSample: extractListSample(body),
            topLevelKeys: Object.keys(body).slice(0, 20),
          }
        : { error: body?.error || body, status: resp.status },
    };
  } catch (err) {
    return { endpoint: 'getReservations (tonight)', status: 0, ok: false, data: { error: err.message } };
  }
}

async function testGetRooms(propId, apiKey) {
  try {
    const url = new URL(`${CB_BASE}getRooms`);
    url.searchParams.set('propertyID', propId);
    url.searchParams.set('pageSize', '100');
    url.searchParams.set('pageNumber', '1');

    const resp = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(30000),
    });
    const body = await resp.json().catch(() => resp.statusText);

    return {
      endpoint: 'getRooms',
      status: resp.status,
      ok: resp.ok,
      data: resp.ok
        ? {
            success: body.success,
            total: body.total,
            count: body.count,
            itemCount: Array.isArray(body.data) ? body.data.length : 0,
            listSample: extractListSample(body),
            topLevelKeys: Object.keys(body).slice(0, 20),
          }
        : { error: body?.error || body, status: resp.status },
    };
  } catch (err) {
    return { endpoint: 'getRooms', status: 0, ok: false, data: { error: err.message } };
  }
}

export async function GET(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const propertyFilter = searchParams.get('property') || null;
    const detailed = searchParams.get('detailed') === 'true';

    const sydneyNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Australia/Sydney' }));
    const today = sydneyNow.toISOString().split('T')[0];

    const results = [];

    for (const prop of CB_PROPERTIES) {
      if (propertyFilter && prop.name !== propertyFilter) continue;

      const apiKey = getApiKey(prop.id);
      if (!apiKey) {
        results.push({
          name: prop.name,
          id: prop.id,
          propertyType: prop.propertyType,
          envKey: CB_ENV_KEY_MAP[prop.id],
          keyConfigured: false,
          message: `No API key set. Set ${CB_ENV_KEY_MAP[prop.id]} in environment.`,
          tests: [],
        });
        continue;
      }

      const endpoints = detailed
        ? [
            testEndpoint(prop.id, apiKey, 'getDashboard', { propertyID: prop.id, date: today }, 'getDashboard'),
            testEndpoint(prop.id, apiKey, 'getRoomsUnassigned', { propertyID: prop.id, pageNumber: 1, pageSize: 100 }, 'getRoomsUnassigned'),
            testGetRooms(prop.id, apiKey),
            testEndpoint(prop.id, apiKey, 'getReservationsWithRateDetails', { propertyID: prop.id, resultsFrom: `${today} 00:00:00`, resultsTo: `${today} 23:59:59`, pageSize: 10, pageNumber: 1 }, 'getReservationsWithRateDetails'),
            testEndpoint(prop.id, apiKey, 'getReservations', { propertyID: prop.id, pageSize: 5, pageNumber: 1 }, 'getReservations'),
            testReservationsTonight(prop.id, apiKey, today),
          ]
        : [
            testEndpoint(prop.id, apiKey, 'getDashboard', { propertyID: prop.id, date: today }, 'getDashboard'),
            testEndpoint(prop.id, apiKey, 'getRoomsUnassigned', { propertyID: prop.id, pageNumber: 1, pageSize: 100 }, 'getRoomsUnassigned'),
            testGetRooms(prop.id, apiKey),
            testEndpoint(prop.id, apiKey, 'getReservations', { propertyID: prop.id, pageSize: 5, pageNumber: 1 }, 'getReservations'),
            testReservationsTonight(prop.id, apiKey, today),
          ];

      const tests = await Promise.all(endpoints);

      const allFailed = tests.every(t => !t.ok);
      const anyAuthFail = tests.some(t => t.status === 401 || t.status === 403);

      results.push({
        name: prop.name,
        id: prop.id,
        propertyType: prop.propertyType,
        envKey: CB_ENV_KEY_MAP[prop.id],
        keyConfigured: true,
        allEndpointsFailed: allFailed,
        authFailed: anyAuthFail,
        message: anyAuthFail
          ? 'Authentication failed — API key may be invalid or expired'
          : allFailed
            ? 'All endpoints failed — check network or API availability'
            : 'Connected',
        tests,
      });
    }

    return NextResponse.json({
      timestamp: new Date().toISOString(),
      sydneyDate: today,
      sydneyTime: sydneyNow.toISOString(),
      utcDate: new Date().toISOString().split('T')[0],
      dateMismatch: today !== new Date().toISOString().split('T')[0],
      results,
    });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
