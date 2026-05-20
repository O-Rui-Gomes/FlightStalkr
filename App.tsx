import AsyncStorage from "@react-native-async-storage/async-storage";
import * as ImagePicker from "expo-image-picker";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { getAirlineName } from "./src/airlines";
import { fetchFlicArrivals, FlightRecord, FlicArrivals } from "./src/flic";

type FilterKey = "all" | "active" | "arrived" | "cancelled" | "missingStand";
type AppMode = "home" | "reception" | "gates" | "board";

const FILTERS: Array<{ key: FilterKey; label: string }> = [
  { key: "all", label: "All" },
  { key: "active", label: "Active" },
  { key: "arrived", label: "Arrived" },
  { key: "cancelled", label: "Cancelled" },
  { key: "missingStand", label: "No stand" }
];

const CUSTOM_LOGOS_STORAGE_KEY = "customAirlineLogos";
const CUSTOM_NAMES_STORAGE_KEY = "customAirlineNames";
const DEPARTURE_DESTINATIONS_STORAGE_KEY = "departureDestinations";

export default function App() {
  const [mode, setMode] = useState<AppMode>("home");
  const [data, setData] = useState<FlicArrivals | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterKey>("active");
  const [selectedAirline, setSelectedAirline] = useState("all");
  const [customLogos, setCustomLogos] = useState<Record<string, string>>({});
  const [customNames, setCustomNames] = useState<Record<string, string>>({});
  const [departureDestinations, setDepartureDestinations] = useState<Record<string, string>>({});
  const [editingAirline, setEditingAirline] = useState("");
  const [editingName, setEditingName] = useState("");
  const [editingDepartureFlight, setEditingDepartureFlight] = useState("");
  const [editingDestination, setEditingDestination] = useState("");

  const load = useCallback(async (isRefresh = false) => {
    setError("");
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    try {
      setData(await fetchFlicArrivals());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load arrivals.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    AsyncStorage.getItem(CUSTOM_LOGOS_STORAGE_KEY)
      .then((stored) => {
        if (stored) {
          setCustomLogos(JSON.parse(stored));
        }
      })
      .catch(() => {
        setCustomLogos({});
      });
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(CUSTOM_NAMES_STORAGE_KEY)
      .then((stored) => {
        if (stored) {
          setCustomNames(JSON.parse(stored));
        }
      })
      .catch(() => {
        setCustomNames({});
      });
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(DEPARTURE_DESTINATIONS_STORAGE_KEY)
      .then((stored) => {
        if (stored) {
          setDepartureDestinations(JSON.parse(stored));
        }
      })
      .catch(() => {
        setDepartureDestinations({});
      });
  }, []);

  const getCompanyName = useCallback((code: string) => {
    return customNames[code] || getAirlineName(code);
  }, [customNames]);

  const airlines = useMemo(() => {
    const logoByAirline = new Map<string, string>();

    for (const flight of data?.flights ?? []) {
      if (!logoByAirline.has(flight.airline)) {
        logoByAirline.set(flight.airline, flight.airlineLogoUrl);
      }
    }

    return [...logoByAirline.entries()]
      .map(([code, defaultLogoUrl]) => ({
        code,
        name: getCompanyName(code),
        logoUrl: customLogos[code] || defaultLogoUrl
      }))
      .sort((a, b) => a.code.localeCompare(b.code));
  }, [customLogos, data?.flights, getCompanyName]);

  const flights = useMemo(() => {
    const normalizedQuery = query.trim().toUpperCase();

    return (data?.flights ?? []).filter((flight) => {
      if (selectedAirline !== "all" && flight.airline !== selectedAirline) {
        return false;
      }

      const matchesFilter =
        filter === "all" ||
        (filter === "active" &&
          flight.remarks !== "ARRIVED" &&
          flight.remarks !== "CANCELED") ||
        (filter === "arrived" && flight.remarks === "ARRIVED") ||
        (filter === "cancelled" && flight.remarks === "CANCELED") ||
        (filter === "missingStand" && !flight.stand);

      if (!matchesFilter) {
        return false;
      }

      if (!normalizedQuery) {
        return true;
      }

      return [
        flight.airline,
        getCompanyName(flight.airline),
        flight.arrivalFlightNumber,
        flight.origin,
        flight.registration,
        flight.aircraftType,
        flight.stand,
        flight.remarks,
        flight.departingFlightNumber
      ]
        .join(" ")
        .toUpperCase()
        .includes(normalizedQuery);
    });
  }, [data?.flights, filter, getCompanyName, query, selectedAirline]);

  const saveCustomLogo = useCallback(async (airline: string, uri: string) => {
    const nextLogos = {
      ...customLogos,
      [airline]: uri
    };

    setCustomLogos(nextLogos);
    await AsyncStorage.setItem(CUSTOM_LOGOS_STORAGE_KEY, JSON.stringify(nextLogos));
  }, [customLogos]);

  const pickAirlineLogo = useCallback(async (airline: string) => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      Alert.alert("Permission needed", "Allow photo access to choose airline logos.");
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      allowsEditing: false,
      mediaTypes: ["images"],
      quality: 0.85
    });

    if (!result.canceled && result.assets[0]?.uri) {
      await saveCustomLogo(airline, result.assets[0].uri);
    }
  }, [saveCustomLogo]);

  const openNameEditor = useCallback((airline: string) => {
    setEditingAirline(airline);
    setEditingName(getCompanyName(airline));
  }, [getCompanyName]);

  const saveCompanyName = useCallback(async () => {
    const trimmedName = editingName.trim();

    if (!editingAirline || !trimmedName) {
      return;
    }

    const nextNames = {
      ...customNames,
      [editingAirline]: trimmedName
    };

    setCustomNames(nextNames);
    await AsyncStorage.setItem(CUSTOM_NAMES_STORAGE_KEY, JSON.stringify(nextNames));
    setEditingAirline("");
    setEditingName("");
  }, [customNames, editingAirline, editingName]);

  const getFlightLogo = useCallback((flight: FlightRecord) => {
    return customLogos[flight.airline] || flight.airlineLogoUrl;
  }, [customLogos]);

  const receptionFlights = useMemo(() => {
    return getReceptionFlights(data?.flights ?? []);
  }, [data?.flights]);

  const gateFlights = useMemo(() => {
    return getGateFlights(data?.flights ?? []);
  }, [data?.flights]);

  const openDestinationEditor = useCallback((departureFlight: string) => {
    setEditingDepartureFlight(departureFlight);
    setEditingDestination(departureDestinations[departureFlight] ?? "");
  }, [departureDestinations]);

  const saveDestination = useCallback(async () => {
    const trimmedDestination = editingDestination.trim().toUpperCase();

    if (!editingDepartureFlight || !trimmedDestination) {
      return;
    }

    const nextDestinations = {
      ...departureDestinations,
      [editingDepartureFlight]: trimmedDestination
    };

    setDepartureDestinations(nextDestinations);
    await AsyncStorage.setItem(
      DEPARTURE_DESTINATIONS_STORAGE_KEY,
      JSON.stringify(nextDestinations)
    );
    setEditingDepartureFlight("");
    setEditingDestination("");
  }, [departureDestinations, editingDepartureFlight, editingDestination]);

  if (mode === "home") {
    return (
      <SafeAreaView style={styles.screen}>
        <StatusBar style="dark" />
        <View style={styles.homeHeader}>
          <Text style={styles.title}>OPO Workboard</Text>
          <Text style={styles.subtitle}>
            {data?.updatedAt ? `Updated ${data.updatedAt}` : "Choose your work mode"}
          </Text>
        </View>

        <View style={styles.homeContent}>
          <Pressable
            onPress={() => setMode("reception")}
            style={styles.modeCardPrimary}
          >
            <Text style={styles.modeTitle}>Acolhimento</Text>
            <Text style={styles.modeDescription}>
              Últimos stands e próximos aviões a chegar.
            </Text>
            <View style={styles.modeStatsRow}>
              <Text style={styles.modeStat}>
                {receptionFlights.recent.length} últimos
              </Text>
              <Text style={styles.modeStat}>
                {receptionFlights.upcoming.length} próximos
              </Text>
            </View>
          </Pressable>

          <Pressable onPress={() => setMode("board")} style={styles.modeCard}>
            <Text style={styles.modeTitleSecondary}>Lista completa</Text>
            <Text style={styles.modeDescriptionSecondary}>
              Pesquisa, filtros por companhia e gestão de logos.
            </Text>
          </Pressable>

          <Pressable onPress={() => setMode("gates")} style={styles.modeCard}>
            <Text style={styles.modeTitleSecondary}>Portas</Text>
            <Text style={styles.modeDescriptionSecondary}>
              Partidas ligadas, destinos, stands e atrasos.
            </Text>
            <View style={styles.modeStatsRowLight}>
              <Text style={styles.modeStatLight}>{gateFlights.length} partidas</Text>
            </View>
          </Pressable>

          <View style={styles.modeCardDisabled}>
            <Text style={styles.modeTitleMuted}>Terceiro trabalho</Text>
            <Text style={styles.modeDescriptionSecondary}>
              Reservado para o terceiro tipo de trabalho.
            </Text>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (mode === "reception") {
    return (
      <SafeAreaView style={styles.screen}>
        <StatusBar style="dark" />
        <View style={styles.headerWithBack}>
          <Pressable onPress={() => setMode("home")} style={styles.backButton}>
            <Text style={styles.backButtonText}>Back</Text>
          </Pressable>
          <View style={styles.headerTitleBlock}>
            <Text style={styles.title}>Acolhimento</Text>
            <Text style={styles.subtitle}>
              {data?.updatedAt ? `Updated ${data.updatedAt}` : "Stands recentes e próximos"}
            </Text>
          </View>
        </View>

        {loading ? (
          <View style={styles.centerState}>
            <ActivityIndicator size="large" color="#006a4e" />
            <Text style={styles.stateText}>Loading arrivals</Text>
          </View>
        ) : error ? (
          <View style={styles.centerState}>
            <Text style={styles.errorText}>{error}</Text>
            <Pressable onPress={() => load()} style={styles.retryButton}>
              <Text style={styles.retryText}>Retry</Text>
            </Pressable>
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={styles.receptionContent}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={() => load(true)} />
            }
          >
            <ReceptionSection
              companyNameFor={getCompanyName}
              flights={receptionFlights.recent}
              logoFor={getFlightLogo}
              onPickLogo={pickAirlineLogo}
              title="Últimos stands"
            />
            <ReceptionSection
              companyNameFor={getCompanyName}
              flights={receptionFlights.upcoming}
              logoFor={getFlightLogo}
              onPickLogo={pickAirlineLogo}
              title="Próximos a chegar"
            />
          </ScrollView>
        )}
      </SafeAreaView>
    );
  }

  if (mode === "gates") {
    return (
      <SafeAreaView style={styles.screen}>
        <StatusBar style="dark" />
        <View style={styles.headerWithBack}>
          <Pressable onPress={() => setMode("home")} style={styles.backButton}>
            <Text style={styles.backButtonText}>Back</Text>
          </Pressable>
          <View style={styles.headerTitleBlock}>
            <Text style={styles.title}>Portas</Text>
            <Text style={styles.subtitle}>
              {data?.updatedAt ? `Updated ${data.updatedAt}` : "Partidas ligadas"}
            </Text>
          </View>
        </View>

        {loading ? (
          <View style={styles.centerState}>
            <ActivityIndicator size="large" color="#006a4e" />
            <Text style={styles.stateText}>Loading arrivals</Text>
          </View>
        ) : error ? (
          <View style={styles.centerState}>
            <Text style={styles.errorText}>{error}</Text>
            <Pressable onPress={() => load()} style={styles.retryButton}>
              <Text style={styles.retryText}>Retry</Text>
            </Pressable>
          </View>
        ) : (
          <FlatList
            contentContainerStyle={styles.gatesContent}
            data={gateFlights}
            keyExtractor={(item) => item.id}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={() => load(true)} />
            }
            renderItem={({ item }) => (
              <GateCard
                companyName={getCompanyName(item.airline)}
                destination={departureDestinations[item.departingFlightNumber] ?? ""}
                flight={item}
                logoUrl={getFlightLogo(item)}
                onEditDestination={() => openDestinationEditor(item.departingFlightNumber)}
                onPickLogo={() => pickAirlineLogo(item.airline)}
              />
            )}
            ListEmptyComponent={
              <View style={styles.centerState}>
                <Text style={styles.stateText}>
                  Não há partidas ligadas aos voos de chegada.
                </Text>
              </View>
            }
          />
        )}

        <DestinationModal
          departureFlight={editingDepartureFlight}
          destination={editingDestination}
          onCancel={() => setEditingDepartureFlight("")}
          onChangeDestination={setEditingDestination}
          onSave={saveDestination}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar style="dark" />
      <View style={styles.headerWithBack}>
        <Pressable onPress={() => setMode("home")} style={styles.backButton}>
          <Text style={styles.backButtonText}>Back</Text>
        </Pressable>
        <View style={styles.headerTitleBlock}>
          <Text style={styles.title}>OPO Arrivals</Text>
          <Text style={styles.subtitle}>
            {data?.updatedAt ? `Updated ${data.updatedAt}` : "TAP FLIC"}
          </Text>
        </View>
      </View>

      <TextInput
        autoCapitalize="characters"
        clearButtonMode="while-editing"
        onChangeText={setQuery}
        placeholder="Search flight, origin, stand, registration"
        placeholderTextColor="#69727f"
        style={styles.search}
        value={query}
      />

      <View style={styles.filterRow}>
        {FILTERS.map((item) => (
          <Pressable
            key={item.key}
            onPress={() => setFilter(item.key)}
            style={[styles.filterButton, filter === item.key && styles.filterButtonActive]}
          >
            <Text
              style={[styles.filterText, filter === item.key && styles.filterTextActive]}
            >
              {item.label}
            </Text>
          </Pressable>
        ))}
      </View>

      <ScrollView
        contentContainerStyle={styles.airlineRow}
        horizontal
        showsHorizontalScrollIndicator={false}
      >
        <Pressable
          onPress={() => setSelectedAirline("all")}
          style={[
            styles.airlineChip,
            selectedAirline === "all" && styles.airlineChipActive
          ]}
        >
          <Text
            style={[
              styles.airlineChipCode,
              selectedAirline === "all" && styles.airlineChipCodeActive
            ]}
          >
            All
          </Text>
          <Text
            style={[
              styles.airlineChipName,
              selectedAirline === "all" && styles.airlineChipNameActive
            ]}
          >
            Companies
          </Text>
        </Pressable>
        {airlines.map((airline) => (
          <Pressable
            key={airline.code}
            onLongPress={() => pickAirlineLogo(airline.code)}
            onPress={() => setSelectedAirline(airline.code)}
            style={[
              styles.airlineChip,
              selectedAirline === airline.code && styles.airlineChipActive
            ]}
          >
            <AirlineLogo
              code={airline.code}
              height={28}
              logoUrl={airline.logoUrl}
              variant={selectedAirline === airline.code ? "active" : "default"}
              width={72}
            />
            <Text
              style={[
                styles.airlineChipCode,
                selectedAirline === airline.code && styles.airlineChipCodeActive
              ]}
            >
              {airline.code}
            </Text>
            <Text
              numberOfLines={1}
              style={[
                styles.airlineChipName,
                selectedAirline === airline.code && styles.airlineChipNameActive
              ]}
            >
              {airline.name}
            </Text>
            {selectedAirline === airline.code && (
              <Pressable
                onPress={() => openNameEditor(airline.code)}
                style={styles.editNameButton}
              >
                <Text style={styles.editNameText}>Edit</Text>
              </Pressable>
            )}
          </Pressable>
        ))}
      </ScrollView>

      {loading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color="#006a4e" />
          <Text style={styles.stateText}>Loading arrivals</Text>
        </View>
      ) : error ? (
        <View style={styles.centerState}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable onPress={() => load()} style={styles.retryButton}>
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          contentContainerStyle={styles.listContent}
          data={flights}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => load(true)} />
          }
          renderItem={({ item }) => (
            <FlightCard
              flight={item}
              companyName={getCompanyName(item.airline)}
              logoUrl={getFlightLogo(item)}
              onPickLogo={() => pickAirlineLogo(item.airline)}
            />
          )}
          ListEmptyComponent={
            <View style={styles.centerState}>
              <Text style={styles.stateText}>No flights match these filters.</Text>
            </View>
          }
        />
      )}

      <Modal
        animationType="fade"
        transparent
        visible={Boolean(editingAirline)}
        onRequestClose={() => setEditingAirline("")}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalPanel}>
            <Text style={styles.modalTitle}>Company name</Text>
            <Text style={styles.modalSubtitle}>{editingAirline}</Text>
            <TextInput
              autoFocus
              onChangeText={setEditingName}
              placeholder="Company name"
              placeholderTextColor="#69727f"
              style={styles.modalInput}
              value={editingName}
            />
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setEditingAirline("")}
                style={styles.modalCancel}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </Pressable>
              <Pressable onPress={saveCompanyName} style={styles.modalSave}>
                <Text style={styles.modalSaveText}>Save</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function FlightCard({
  flight,
  companyName,
  logoUrl,
  onPickLogo
}: {
  flight: FlightRecord;
  companyName: string;
  logoUrl: string;
  onPickLogo: () => void;
}) {
  const statusStyle =
    flight.remarks === "CANCELED"
      ? styles.statusCancelled
      : flight.remarks === "ARRIVED"
        ? styles.statusArrived
        : styles.statusOpen;

  return (
    <View style={styles.card}>
      <View style={styles.cardTop}>
        <View style={styles.standBlock}>
          <Text style={styles.standLabel}>Stand</Text>
          <Text style={styles.standValue}>{flight.stand || "-"}</Text>
        </View>
        <View style={styles.flightIdentity}>
          <Pressable onPress={onPickLogo} style={styles.logoButton}>
            <AirlineLogo
              code={flight.airline}
              height={58}
              logoUrl={logoUrl}
              width={120}
            />
          </Pressable>
          <View style={styles.flightTextBlock}>
            <Text style={styles.flightNumber}>{flight.arrivalFlightNumber}</Text>
            <Text numberOfLines={1} style={styles.airlineName}>
              {companyName}
            </Text>
            <Text style={styles.route}>{flight.origin || "Origin missing"}</Text>
          </View>
        </View>
      </View>

      <View style={styles.timeGrid}>
        <Metric label="STA" value={flight.sta} />
        <Metric label="ETA" value={flight.eta} />
        <Metric label="ATA" value={flight.ata} />
        <Metric label="STD" value={flight.std} />
      </View>

      <View style={styles.detailsRow}>
        <Text style={styles.detailText}>REG {flight.registration || "-"}</Text>
        <Text style={styles.detailText}>TYPE {flight.aircraftType || "-"}</Text>
      </View>

      <View style={styles.footerRow}>
        <Text style={[styles.status, statusStyle]}>{flight.remarks || "SCHEDULED"}</Text>
        <Text style={styles.linkFlight}>{flight.departingFlightNumber || "No link"}</Text>
      </View>
    </View>
  );
}

function ReceptionSection({
  companyNameFor,
  flights,
  logoFor,
  onPickLogo,
  title
}: {
  companyNameFor: (code: string) => string;
  flights: FlightRecord[];
  logoFor: (flight: FlightRecord) => string;
  onPickLogo: (airline: string) => void;
  title: string;
}) {
  return (
    <View style={styles.receptionSection}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{title}</Text>
        <Text style={styles.sectionCount}>{flights.length}</Text>
      </View>
      {flights.length === 0 ? (
        <Text style={styles.emptySectionText}>Sem voos nesta secção.</Text>
      ) : (
        flights.map((flight) => (
          <ReceptionCard
            companyName={companyNameFor(flight.airline)}
            flight={flight}
            key={flight.id}
            logoUrl={logoFor(flight)}
            onPickLogo={() => onPickLogo(flight.airline)}
          />
        ))
      )}
    </View>
  );
}

function ReceptionCard({
  companyName,
  flight,
  logoUrl,
  onPickLogo
}: {
  companyName: string;
  flight: FlightRecord;
  logoUrl: string;
  onPickLogo: () => void;
}) {
  const bestArrivalTime = flight.ata || flight.eta || flight.sta;
  const timeLabel = flight.ata ? "ATA" : flight.eta ? "ETA" : "STA";

  return (
    <View style={styles.receptionCard}>
      <View style={styles.receptionStand}>
        <Text style={styles.receptionStandLabel}>Stand</Text>
        <Text style={styles.receptionStandValue}>{flight.stand || "-"}</Text>
      </View>
      <Pressable onPress={onPickLogo} style={styles.receptionLogoButton}>
        <AirlineLogo
          code={flight.airline}
          height={46}
          logoUrl={logoUrl}
          width={92}
        />
      </Pressable>
      <View style={styles.receptionInfo}>
        <Text style={styles.receptionFlight}>{flight.arrivalFlightNumber}</Text>
        <Text numberOfLines={1} style={styles.receptionCompany}>
          {companyName}
        </Text>
        <Text style={styles.receptionRoute}>{flight.origin || "Origin missing"}</Text>
      </View>
      <View style={styles.receptionTime}>
        <Text style={styles.receptionTimeLabel}>{timeLabel}</Text>
        <Text style={styles.receptionTimeValue}>{bestArrivalTime || "-"}</Text>
      </View>
    </View>
  );
}

function GateCard({
  companyName,
  destination,
  flight,
  logoUrl,
  onEditDestination,
  onPickLogo
}: {
  companyName: string;
  destination: string;
  flight: FlightRecord;
  logoUrl: string;
  onEditDestination: () => void;
  onPickLogo: () => void;
}) {
  const arrivalTime = flight.ata || flight.eta || flight.sta;
  const arrivalLabel = flight.ata ? "ATA" : flight.eta ? "ETA" : "STA";
  const delay = getArrivalDelay(flight);
  const delayStyle =
    delay.status === "late"
      ? styles.delayLate
      : delay.status === "early"
        ? styles.delayEarly
        : styles.delayOnTime;

  return (
    <View style={styles.gateCard}>
      <View style={styles.gateTopRow}>
        <View style={styles.gateStand}>
          <Text style={styles.gateStandLabel}>Stand</Text>
          <Text style={styles.gateStandValue}>{flight.stand || "-"}</Text>
        </View>

        <Pressable onPress={onPickLogo} style={styles.gateLogoButton}>
          <AirlineLogo
            code={flight.airline}
            height={48}
            logoUrl={logoUrl}
            width={98}
          />
        </Pressable>

        <View style={styles.gateFlightBlock}>
          <Text style={styles.gateDepartureFlight}>
            {flight.departingFlightNumber || "Sem partida"}
          </Text>
          <Text numberOfLines={1} style={styles.gateCompany}>
            {companyName}
          </Text>
          <Pressable onPress={onEditDestination} style={styles.destinationButton}>
            <Text style={destination ? styles.destinationText : styles.destinationMissing}>
              {destination || "Adicionar destino"}
            </Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.gateMetaRow}>
        <View style={styles.gateMetaItem}>
          <Text style={styles.gateMetaLabel}>Chegada</Text>
          <Text style={styles.gateMetaValue}>{flight.arrivalFlightNumber}</Text>
        </View>
        <View style={styles.gateMetaItem}>
          <Text style={styles.gateMetaLabel}>{arrivalLabel}</Text>
          <Text style={styles.gateMetaValue}>{arrivalTime || "-"}</Text>
        </View>
        <View style={styles.gateMetaItem}>
          <Text style={styles.gateMetaLabel}>STD</Text>
          <Text style={styles.gateMetaValue}>{flight.std || "-"}</Text>
        </View>
        <View style={[styles.gateMetaItem, delayStyle]}>
          <Text style={styles.gateMetaLabel}>Atraso</Text>
          <Text style={styles.gateMetaValue}>{delay.label}</Text>
        </View>
      </View>
    </View>
  );
}

function DestinationModal({
  departureFlight,
  destination,
  onCancel,
  onChangeDestination,
  onSave
}: {
  departureFlight: string;
  destination: string;
  onCancel: () => void;
  onChangeDestination: (value: string) => void;
  onSave: () => void;
}) {
  return (
    <Modal
      animationType="fade"
      transparent
      visible={Boolean(departureFlight)}
      onRequestClose={onCancel}
    >
      <View style={styles.modalBackdrop}>
        <View style={styles.modalPanel}>
          <Text style={styles.modalTitle}>Destino da partida</Text>
          <Text style={styles.modalSubtitle}>{departureFlight}</Text>
          <TextInput
            autoCapitalize="characters"
            autoFocus
            onChangeText={onChangeDestination}
            placeholder="Ex: LIS, MAD, CDG"
            placeholderTextColor="#69727f"
            style={styles.modalInput}
            value={destination}
          />
          <View style={styles.modalActions}>
            <Pressable onPress={onCancel} style={styles.modalCancel}>
              <Text style={styles.modalCancelText}>Cancel</Text>
            </Pressable>
            <Pressable onPress={onSave} style={styles.modalSave}>
              <Text style={styles.modalSaveText}>Save</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function AirlineLogo({
  code,
  height,
  logoUrl,
  width,
  variant = "default"
}: {
  code: string;
  height: number;
  logoUrl: string;
  width: number;
  variant?: "default" | "active";
}) {
  const fallbackStyle = [
    styles.logoFallback,
    { height, width },
    variant === "active" && styles.logoFallbackActive
  ];

  if (!logoUrl) {
    return (
      <View style={fallbackStyle}>
        <Text style={[styles.logoFallbackText, variant === "active" && styles.logoFallbackTextActive]}>
          {code}
        </Text>
      </View>
    );
  }

  return (
    <Image
      resizeMode="contain"
      source={{ uri: logoUrl }}
      style={[
        styles.logoImage,
        { height, width }
      ]}
    />
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{value || "-"}</Text>
    </View>
  );
}

function getReceptionFlights(flights: FlightRecord[]) {
  const now = new Date();
  const nowMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();

  const candidates = flights
    .filter((flight) => flight.remarks !== "CANCELED")
    .map((flight) => ({
      flight,
      arrivalMinutes: timeToMinutes(flight.ata || flight.eta || flight.sta),
      hasArrived: Boolean(flight.ata) || flight.remarks === "ARRIVED"
    }))
    .filter((item) => item.arrivalMinutes !== null)
    .map((item) => ({
      ...item,
      delta: signedMinuteDelta(item.arrivalMinutes as number, nowMinutes)
    }));

  const recent = candidates
    .filter((item) => item.hasArrived || item.delta <= 0)
    .sort((a, b) => b.delta - a.delta)
    .slice(0, 8)
    .map((item) => item.flight);

  const upcoming = candidates
    .filter((item) => !item.hasArrived && item.delta >= -20)
    .sort((a, b) => a.delta - b.delta)
    .slice(0, 10)
    .map((item) => item.flight);

  return { recent, upcoming };
}

function getGateFlights(flights: FlightRecord[]) {
  return flights
    .filter((flight) => {
      return (
        flight.remarks !== "CANCELED" &&
        Boolean(flight.departingFlightNumber) &&
        Boolean(flight.std)
      );
    })
    .sort((a, b) => {
      return (timeToMinutes(a.std) ?? 9999) - (timeToMinutes(b.std) ?? 9999);
    });
}

function getArrivalDelay(flight: FlightRecord) {
  const planned = timeToMinutes(flight.sta);
  const actual = timeToMinutes(flight.ata || flight.eta);

  if (planned === null || actual === null) {
    return { label: "-", status: "unknown" as const };
  }

  const delay = signedMinuteDelta(actual, planned);

  if (delay > 4) {
    return { label: `+${delay}`, status: "late" as const };
  }

  if (delay < -4) {
    return { label: `${delay}`, status: "early" as const };
  }

  return { label: "OK", status: "onTime" as const };
}

function timeToMinutes(time: string): number | null {
  const match = time.match(/^(\d{1,2}):(\d{2})$/);

  if (!match) {
    return null;
  }

  return Number(match[1]) * 60 + Number(match[2]);
}

function signedMinuteDelta(timeMinutes: number, nowMinutes: number): number {
  let delta = timeMinutes - nowMinutes;

  if (delta > 720) {
    delta -= 1440;
  }

  if (delta < -720) {
    delta += 1440;
  }

  return delta;
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#f6f7f9"
  },
  header: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 10
  },
  homeHeader: {
    paddingHorizontal: 18,
    paddingTop: 20,
    paddingBottom: 12
  },
  homeContent: {
    gap: 12,
    paddingHorizontal: 18,
    paddingTop: 8
  },
  modeCardPrimary: {
    backgroundColor: "#133f34",
    borderRadius: 8,
    padding: 18
  },
  modeCard: {
    backgroundColor: "#ffffff",
    borderColor: "#dfe3e8",
    borderRadius: 8,
    borderWidth: 1,
    padding: 16
  },
  modeCardDisabled: {
    backgroundColor: "#eef1f4",
    borderColor: "#dfe3e8",
    borderRadius: 8,
    borderWidth: 1,
    padding: 16
  },
  modeTitle: {
    color: "#ffffff",
    fontSize: 24,
    fontWeight: "900"
  },
  modeTitleSecondary: {
    color: "#111827",
    fontSize: 20,
    fontWeight: "900"
  },
  modeTitleMuted: {
    color: "#69727f",
    fontSize: 20,
    fontWeight: "900"
  },
  modeDescription: {
    color: "#d9f0e8",
    fontSize: 15,
    fontWeight: "700",
    marginTop: 6
  },
  modeDescriptionSecondary: {
    color: "#5d6673",
    fontSize: 14,
    fontWeight: "700",
    marginTop: 5
  },
  modeStatsRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 16
  },
  modeStatsRowLight: {
    flexDirection: "row",
    gap: 8,
    marginTop: 12
  },
  modeStat: {
    backgroundColor: "#ffffff",
    borderRadius: 6,
    color: "#133f34",
    fontSize: 13,
    fontWeight: "900",
    overflow: "hidden",
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  modeStatLight: {
    backgroundColor: "#e9edf2",
    borderRadius: 6,
    color: "#253041",
    fontSize: 13,
    fontWeight: "900",
    overflow: "hidden",
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  headerWithBack: {
    alignItems: "center",
    flexDirection: "row",
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 10
  },
  backButton: {
    backgroundColor: "#e9edf2",
    borderRadius: 8,
    marginRight: 12,
    paddingHorizontal: 12,
    paddingVertical: 9
  },
  backButtonText: {
    color: "#253041",
    fontSize: 13,
    fontWeight: "900"
  },
  headerTitleBlock: {
    flex: 1
  },
  title: {
    color: "#111827",
    fontSize: 28,
    fontWeight: "800"
  },
  subtitle: {
    color: "#5d6673",
    fontSize: 14,
    marginTop: 2
  },
  search: {
    backgroundColor: "#ffffff",
    borderColor: "#d7dce2",
    borderRadius: 8,
    borderWidth: 1,
    color: "#111827",
    fontSize: 15,
    height: 46,
    marginHorizontal: 18,
    paddingHorizontal: 14
  },
  filterRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: 18,
    paddingVertical: 12
  },
  filterButton: {
    backgroundColor: "#e9edf2",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8
  },
  filterButtonActive: {
    backgroundColor: "#006a4e"
  },
  filterText: {
    color: "#253041",
    fontSize: 13,
    fontWeight: "700"
  },
  filterTextActive: {
    color: "#ffffff"
  },
  airlineRow: {
    gap: 8,
    paddingBottom: 12,
    paddingHorizontal: 18
  },
  airlineChip: {
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderColor: "#d7dce2",
    borderRadius: 8,
    borderWidth: 1,
    minHeight: 88,
    paddingHorizontal: 10,
    paddingVertical: 8,
    width: 112
  },
  airlineChipActive: {
    backgroundColor: "#133f34",
    borderColor: "#133f34"
  },
  airlineChipCode: {
    color: "#172033",
    fontSize: 14,
    fontWeight: "900",
    marginTop: 5
  },
  airlineChipCodeActive: {
    color: "#ffffff"
  },
  airlineChipName: {
    color: "#5d6673",
    fontSize: 11,
    fontWeight: "700",
    marginTop: 1,
    textAlign: "center",
    width: "100%"
  },
  airlineChipNameActive: {
    color: "#d9f0e8"
  },
  editNameButton: {
    backgroundColor: "#ffffff",
    borderRadius: 6,
    marginTop: 6,
    paddingHorizontal: 8,
    paddingVertical: 4
  },
  editNameText: {
    color: "#133f34",
    fontSize: 11,
    fontWeight: "900"
  },
  listContent: {
    paddingHorizontal: 18,
    paddingBottom: 28
  },
  card: {
    backgroundColor: "#ffffff",
    borderColor: "#dfe3e8",
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 10,
    padding: 14
  },
  cardTop: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12
  },
  flightIdentity: {
    alignItems: "center",
    flex: 1,
    flexDirection: "row"
  },
  logoButton: {
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10
  },
  logoImage: {
    backgroundColor: "transparent"
  },
  logoFallback: {
    alignItems: "center",
    backgroundColor: "#e9edf2",
    borderRadius: 8,
    justifyContent: "center"
  },
  logoFallbackActive: {
    backgroundColor: "#ffffff",
    borderColor: "#ffffff"
  },
  logoFallbackText: {
    color: "#253041",
    fontSize: 11,
    fontWeight: "900"
  },
  logoFallbackTextActive: {
    color: "#133f34"
  },
  flightTextBlock: {
    flex: 1
  },
  flightNumber: {
    color: "#101828",
    fontSize: 24,
    fontWeight: "800"
  },
  airlineName: {
    color: "#4b5563",
    fontSize: 13,
    fontWeight: "700",
    marginTop: 1
  },
  route: {
    color: "#8a2f23",
    fontSize: 16,
    fontWeight: "800",
    marginTop: 2
  },
  standBlock: {
    alignItems: "center",
    backgroundColor: "#eaf2ff",
    borderRadius: 8,
    minWidth: 74,
    paddingHorizontal: 10,
    paddingVertical: 8
  },
  standLabel: {
    color: "#42607c",
    fontSize: 11,
    fontWeight: "700",
    textTransform: "uppercase"
  },
  standValue: {
    color: "#0b4f9c",
    fontSize: 21,
    fontWeight: "900"
  },
  timeGrid: {
    flexDirection: "row",
    gap: 8,
    marginTop: 14
  },
  metric: {
    backgroundColor: "#f3f5f7",
    borderRadius: 8,
    flex: 1,
    paddingVertical: 8
  },
  metricLabel: {
    color: "#69727f",
    fontSize: 11,
    fontWeight: "800",
    textAlign: "center"
  },
  metricValue: {
    color: "#1f2937",
    fontSize: 15,
    fontWeight: "800",
    marginTop: 2,
    textAlign: "center"
  },
  detailsRow: {
    flexDirection: "row",
    gap: 12,
    marginTop: 12
  },
  detailText: {
    color: "#4b5563",
    fontSize: 13,
    fontWeight: "700"
  },
  footerRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 12
  },
  status: {
    borderRadius: 6,
    fontSize: 12,
    fontWeight: "900",
    overflow: "hidden",
    paddingHorizontal: 8,
    paddingVertical: 5
  },
  statusArrived: {
    backgroundColor: "#e7f6ed",
    color: "#0f7a3e"
  },
  statusCancelled: {
    backgroundColor: "#ffe8e6",
    color: "#b3261e"
  },
  statusOpen: {
    backgroundColor: "#fff5d7",
    color: "#8a5a00"
  },
  linkFlight: {
    color: "#315cbd",
    fontSize: 14,
    fontWeight: "800"
  },
  centerState: {
    alignItems: "center",
    flex: 1,
    justifyContent: "center",
    padding: 24
  },
  stateText: {
    color: "#5d6673",
    fontSize: 15,
    marginTop: 12,
    textAlign: "center"
  },
  errorText: {
    color: "#b3261e",
    fontSize: 15,
    textAlign: "center"
  },
  retryButton: {
    backgroundColor: "#006a4e",
    borderRadius: 8,
    marginTop: 14,
    paddingHorizontal: 16,
    paddingVertical: 10
  },
  retryText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "800"
  },
  receptionContent: {
    paddingHorizontal: 18,
    paddingBottom: 28
  },
  receptionSection: {
    marginTop: 8
  },
  sectionHeader: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 8
  },
  sectionTitle: {
    color: "#111827",
    fontSize: 19,
    fontWeight: "900"
  },
  sectionCount: {
    backgroundColor: "#e9edf2",
    borderRadius: 6,
    color: "#253041",
    fontSize: 13,
    fontWeight: "900",
    overflow: "hidden",
    paddingHorizontal: 8,
    paddingVertical: 4
  },
  emptySectionText: {
    color: "#69727f",
    fontSize: 14,
    fontWeight: "700",
    paddingBottom: 14
  },
  receptionCard: {
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderColor: "#dfe3e8",
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: "row",
    marginBottom: 9,
    padding: 10
  },
  receptionStand: {
    alignItems: "center",
    backgroundColor: "#eaf2ff",
    borderRadius: 8,
    minWidth: 68,
    paddingHorizontal: 8,
    paddingVertical: 8
  },
  receptionStandLabel: {
    color: "#42607c",
    fontSize: 10,
    fontWeight: "800",
    textTransform: "uppercase"
  },
  receptionStandValue: {
    color: "#0b4f9c",
    fontSize: 21,
    fontWeight: "900"
  },
  receptionLogoButton: {
    alignItems: "center",
    justifyContent: "center",
    marginHorizontal: 9
  },
  receptionInfo: {
    flex: 1
  },
  receptionFlight: {
    color: "#101828",
    fontSize: 20,
    fontWeight: "900"
  },
  receptionCompany: {
    color: "#4b5563",
    fontSize: 12,
    fontWeight: "700",
    marginTop: 1
  },
  receptionRoute: {
    color: "#8a2f23",
    fontSize: 16,
    fontWeight: "900",
    marginTop: 1
  },
  receptionTime: {
    alignItems: "center",
    backgroundColor: "#f3f5f7",
    borderRadius: 8,
    minWidth: 58,
    paddingHorizontal: 8,
    paddingVertical: 8
  },
  receptionTimeLabel: {
    color: "#69727f",
    fontSize: 10,
    fontWeight: "900"
  },
  receptionTimeValue: {
    color: "#1f2937",
    fontSize: 15,
    fontWeight: "900",
    marginTop: 2
  },
  gatesContent: {
    paddingHorizontal: 18,
    paddingBottom: 28
  },
  gateCard: {
    backgroundColor: "#ffffff",
    borderColor: "#dfe3e8",
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 10,
    padding: 12
  },
  gateTopRow: {
    alignItems: "center",
    flexDirection: "row"
  },
  gateStand: {
    alignItems: "center",
    backgroundColor: "#eaf2ff",
    borderRadius: 8,
    minWidth: 68,
    paddingHorizontal: 8,
    paddingVertical: 8
  },
  gateStandLabel: {
    color: "#42607c",
    fontSize: 10,
    fontWeight: "800",
    textTransform: "uppercase"
  },
  gateStandValue: {
    color: "#0b4f9c",
    fontSize: 21,
    fontWeight: "900"
  },
  gateLogoButton: {
    alignItems: "center",
    justifyContent: "center",
    marginHorizontal: 10
  },
  gateFlightBlock: {
    flex: 1
  },
  gateDepartureFlight: {
    color: "#101828",
    fontSize: 22,
    fontWeight: "900"
  },
  gateCompany: {
    color: "#4b5563",
    fontSize: 12,
    fontWeight: "700",
    marginTop: 1
  },
  destinationButton: {
    alignSelf: "flex-start",
    marginTop: 5
  },
  destinationText: {
    backgroundColor: "#e7f6ed",
    borderRadius: 6,
    color: "#0f7a3e",
    fontSize: 15,
    fontWeight: "900",
    overflow: "hidden",
    paddingHorizontal: 8,
    paddingVertical: 4
  },
  destinationMissing: {
    backgroundColor: "#fff5d7",
    borderRadius: 6,
    color: "#8a5a00",
    fontSize: 13,
    fontWeight: "900",
    overflow: "hidden",
    paddingHorizontal: 8,
    paddingVertical: 4
  },
  gateMetaRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 12
  },
  gateMetaItem: {
    alignItems: "center",
    backgroundColor: "#f3f5f7",
    borderRadius: 8,
    flex: 1,
    paddingVertical: 8
  },
  gateMetaLabel: {
    color: "#69727f",
    fontSize: 10,
    fontWeight: "900"
  },
  gateMetaValue: {
    color: "#1f2937",
    fontSize: 14,
    fontWeight: "900",
    marginTop: 2
  },
  delayLate: {
    backgroundColor: "#ffe8e6"
  },
  delayEarly: {
    backgroundColor: "#eaf2ff"
  },
  delayOnTime: {
    backgroundColor: "#e7f6ed"
  },
  modalBackdrop: {
    alignItems: "center",
    backgroundColor: "rgba(17, 24, 39, 0.45)",
    flex: 1,
    justifyContent: "center",
    padding: 22
  },
  modalPanel: {
    backgroundColor: "#ffffff",
    borderRadius: 8,
    padding: 18,
    width: "100%"
  },
  modalTitle: {
    color: "#111827",
    fontSize: 20,
    fontWeight: "900"
  },
  modalSubtitle: {
    color: "#5d6673",
    fontSize: 14,
    fontWeight: "800",
    marginTop: 3
  },
  modalInput: {
    borderColor: "#d7dce2",
    borderRadius: 8,
    borderWidth: 1,
    color: "#111827",
    fontSize: 16,
    height: 48,
    marginTop: 14,
    paddingHorizontal: 12
  },
  modalActions: {
    flexDirection: "row",
    gap: 10,
    justifyContent: "flex-end",
    marginTop: 14
  },
  modalCancel: {
    backgroundColor: "#e9edf2",
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 10
  },
  modalCancelText: {
    color: "#253041",
    fontSize: 14,
    fontWeight: "800"
  },
  modalSave: {
    backgroundColor: "#006a4e",
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 10
  },
  modalSaveText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "900"
  }
});
