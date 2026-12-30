import { useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map,
  Pin,
  useAdvancedMarkerRef,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { ExternalLink, MapPin } from 'lucide-react';

interface LocationMapProps {
  businessName: string;
  addressLine: string;
  city: string;
  stateName: string;
  mapLat?: number | null;
  mapLng?: number | null;
  heightClass?: string;
}

const API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
const IKOM_CACHE_KEY = 'hk_gmp_ikom_center_v1';

interface Coords {
  lat: number;
  lng: number;
  label: string;
  isExact: boolean;
}

function IkomMapContent({
  businessName,
  addressLine,
  city,
  stateName,
  mapLat,
  mapLng,
}: Omit<LocationMapProps, 'heightClass'>) {
  const placesLib = useMapsLibrary('places');
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [infoOpen, setInfoOpen] = useState(true);
  const [coords, setCoords] = useState<Coords | null>(() => {
    if (typeof mapLat === 'number' && typeof mapLng === 'number') {
      return {
        lat: mapLat,
        lng: mapLng,
        label: addressLine,
        isExact: true,
      };
    }
    try {
      const cached = window.sessionStorage.getItem(IKOM_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as { lat: number; lng: number; label: string };
        if (typeof parsed.lat === 'number' && typeof parsed.lng === 'number') {
          return { ...parsed, isExact: false };
        }
      }
    } catch {
      // ignore storage errors
    }
    return null;
  });
  const [lookupError, setLookupError] = useState<string | null>(null);
  const lastFetchedQueryRef = useRef<string | null>(null);

  const hasExactCoords = typeof mapLat === 'number' && typeof mapLng === 'number';
  const queryText = `${city}, ${stateName}, Nigeria`;

  useEffect(() => {
    if (hasExactCoords) {
      setCoords({
        lat: mapLat!,
        lng: mapLng!,
        label: addressLine,
        isExact: true,
      });
      setLookupError(null);
      return;
    }

    if (!placesLib || coords || lastFetchedQueryRef.current === queryText) {
      return;
    }

    let cancelled = false;
    lastFetchedQueryRef.current = queryText;

    placesLib.Place.searchByText({
      textQuery: queryText,
      fields: ['location', 'displayName', 'formattedAddress'],
      maxResultCount: 1,
    })
      .then(
        (res: {
          places?: Array<{
            location?: { lat: () => number; lng: () => number } | null;
            formattedAddress?: string | null;
          }>;
        }) => {
        if (cancelled) return;
        const first = res.places?.[0];
        const loc = first?.location;
        if (!loc) {
          setLookupError('Unable to locate area on Google Maps right now.');
          return;
        }
        const resolved = {
          lat: loc.lat(),
          lng: loc.lng(),
          label: first.formattedAddress || queryText,
        };
        try {
          window.sessionStorage.setItem(IKOM_CACHE_KEY, JSON.stringify(resolved));
        } catch {
          // ignore
        }
        setCoords({ ...resolved, isExact: false });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('429') ||
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('OVER_QUERY_LIMIT')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setLookupError('Map preview is temporarily unavailable. Use Open in Google Maps below.');
      });

    return () => {
      cancelled = true;
    };
  }, [placesLib, hasExactCoords, mapLat, mapLng, addressLine, queryText, coords]);

  if (lookupError && !coords) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-[#211D1A] px-6 text-center text-sm text-[#D6C9B8]">
        <MapPin className="mb-3 h-7 w-7 text-[#C49A45]" aria-hidden="true" />
        <p>{lookupError}</p>
      </div>
    );
  }

  if (!coords) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-[#211D1A] text-sm text-[#D6C9B8]/80">
        <MapPin className="mb-2 h-6 w-6 text-[#C49A45]" aria-hidden="true" />
        <span>Loading {city} map...</span>
      </div>
    );
  }

  const directionsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${coords.lat},${coords.lng}`
  )}`;

  return (
    <Map
      key={`${coords.lat.toFixed(5)}-${coords.lng.toFixed(5)}-${coords.isExact ? 'exact' : 'area'}`}
      mapId="DEMO_MAP_ID"
      defaultCenter={{ lat: coords.lat, lng: coords.lng }}
      defaultZoom={coords.isExact ? 16 : 13}
      gestureHandling="cooperative"
      mapTypeControl={false}
      streetViewControl={false}
      fullscreenControl
      internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
      className="h-full w-full"
    >
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: coords.lat, lng: coords.lng }}
        onClick={() => setInfoOpen((prev) => !prev)}
        title={businessName}
      >
        <Pin background="#C2521F" borderColor="#171412" glyphColor="#F8F3EC" scale={1.15} />
      </AdvancedMarker>

      {infoOpen && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={240}
          onCloseClick={() => setInfoOpen(false)}
        >
          <div className="p-1 text-[#171412]">
            <div className="font-semibold">{businessName}</div>
            <div className="mt-0.5 text-xs text-[#5C5147]">
              {coords.isExact
                ? addressLine
                : `${coords.label} · Area preview (set exact pin in Admin Settings)`}
            </div>
            <a
              href={directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#C2521F] hover:underline"
            >
              Get directions
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
        </InfoWindow>
      )}
    </Map>
  );
}

export function LocationMap({
  businessName,
  addressLine,
  city,
  stateName,
  mapLat,
  mapLng,
  heightClass = 'h-[340px] sm:h-[380px]',
}: LocationMapProps) {
  const hasExactCoords = typeof mapLat === 'number' && typeof mapLng === 'number';
  const fallbackMapsUrl = hasExactCoords
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${mapLat},${mapLng}`)}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${city}, ${stateName}, Nigeria`)}`;

  return (
    <div className="overflow-hidden rounded-lg border border-[#DDD2C2] bg-[#211D1A] shadow-sm">
      <div className={`relative w-full ${heightClass}`}>
        {API_KEY ? (
          <APIProvider apiKey={API_KEY} libraries={['marker', 'places']} language="en" region="NG">
            <IkomMapContent
              businessName={businessName}
              addressLine={addressLine}
              city={city}
              stateName={stateName}
              mapLat={mapLat}
              mapLng={mapLng}
            />
          </APIProvider>
        ) : (
          <div className="flex h-full flex-col items-center justify-center bg-[#211D1A] px-6 text-center text-sm text-[#D6C9B8]">
            <MapPin className="mb-3 h-7 w-7 text-[#C49A45]" aria-hidden="true" />
            <p className="font-medium text-[#F8F3EC]">
              {city}, {stateName}
            </p>
            <p className="mt-1 max-w-xs text-xs text-[#D6C9B8]/75">
              Interactive map loads when the Google Maps key is active.
            </p>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#362F29] bg-[#171412] px-4 py-3 text-xs text-[#D6C9B8]">
        <span>
          {hasExactCoords
            ? 'Pinned restaurant coordinates'
            : `Showing ${city} area — pin exact street coordinates in Admin Settings`}
        </span>
        <a
          href={fallbackMapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[#C49A45]/50 px-3 font-semibold text-[#D9B86C] transition-colors hover:bg-[#2A2521]"
        >
          Open in Google Maps
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}
