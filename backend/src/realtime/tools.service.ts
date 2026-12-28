import { Injectable } from '@nestjs/common';

// Tools the LLM can call. To add one: describe it in TOOL_DEFINITIONS and handle it in run().
export const TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'get_weather',
      description:
        'Live weather for a place: current conditions plus the forecast for today and tomorrow.',
      parameters: {
        type: 'object',
        properties: {
          city: {
            type: 'string',
            description: 'City or town name written in English letters, e.g. "Bengaluru", "Pune", "Ahmedabad".',
          },
        },
        required: ['city'],
      },
    },
  },
];

const TIMEOUT_MS = 15_000;

// WMO weather codes used by Open-Meteo.
const WEATHER_CODES: Record<number, string> = {
  0: 'clear sky', 1: 'mainly clear', 2: 'partly cloudy', 3: 'overcast',
  45: 'fog', 48: 'fog', 51: 'light drizzle', 53: 'drizzle', 55: 'heavy drizzle',
  61: 'light rain', 63: 'rain', 65: 'heavy rain', 66: 'freezing rain', 67: 'freezing rain',
  71: 'light snow', 73: 'snow', 75: 'heavy snow', 77: 'snow grains',
  80: 'light showers', 81: 'showers', 82: 'heavy showers',
  95: 'thunderstorm', 96: 'thunderstorm with hail', 99: 'thunderstorm with hail',
};

@Injectable()
export class ToolsService {
  // Runs a tool and returns its result as JSON text for the LLM.
  async run(name: string, rawArguments: string): Promise<string> {
    try {
      const args = JSON.parse(rawArguments || '{}');
      if (name === 'get_weather') return JSON.stringify(await this.getWeather(String(args.city ?? '')));
      return JSON.stringify({ error: `Unknown tool ${name}` });
    } catch (error) {
      console.error(`Tool ${name} failed:`, (error as Error).message);
      return JSON.stringify({ error: 'The weather service is not reachable right now.' });
    }
  }

  // Free Open-Meteo APIs, no key needed: find the place, then fetch its forecast.
  private async getWeather(city: string) {
    if (!city.trim()) return { error: 'No city given. Ask the user which city.' };

    const geo = await this.getJson(
      `https://geocoding-api.open-meteo.com/v1/search?count=1&name=${encodeURIComponent(city)}`,
    );
    const place = geo.results?.[0];
    if (!place) return { error: `Could not find a place called "${city}".` };

    const weather = await this.getJson(
      'https://api.open-meteo.com/v1/forecast?timezone=auto&forecast_days=2' +
        `&latitude=${place.latitude}&longitude=${place.longitude}` +
        '&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code' +
        '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    );

    const day = (i: number) => ({
      date: weather.daily.time[i],
      condition: WEATHER_CODES[weather.daily.weather_code[i]] ?? 'unknown',
      max_temperature_c: weather.daily.temperature_2m_max[i],
      min_temperature_c: weather.daily.temperature_2m_min[i],
      rain_chance_percent: weather.daily.precipitation_probability_max[i],
    });

    return {
      place: [place.name, place.admin1, place.country].filter(Boolean).join(', '),
      now: {
        time: weather.current.time,
        condition: WEATHER_CODES[weather.current.weather_code] ?? 'unknown',
        temperature_c: weather.current.temperature_2m,
        feels_like_c: weather.current.apparent_temperature,
        humidity_percent: weather.current.relative_humidity_2m,
        wind_kmh: weather.current.wind_speed_10m,
      },
      today: day(0),
      tomorrow: day(1),
    };
  }

  private async getJson(url: string) {
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw new Error(`${url} -> ${response.status}`);
    return response.json();
  }
}
