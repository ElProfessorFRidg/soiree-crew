import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { api } from "@/server/api";
import { sessionStillCurrent, useSession } from "@/server/session";
import { useAppStore } from "@/state/store";
import { askPermission } from "@/system/askPermission";

const SIDE = 256;
const QUALITY = 0.7;

export type PhotoResult = { photo: string } | { cancelled: true } | { refused: "again" | "settings" };

/**
 * O-04: the profile photo. The permission is asked after its own explanation, the middle square is
 * kept, re-encoded small (which drops the location) and returned as a data address, kept on this phone and sent to the server once there is an account.
 */
export async function pickProfilePhoto(source: "camera" | "library"): Promise<PhotoResult> {
  const permission = await askPermission(source === "camera" ? "camera" : "photos", source === "camera" ? "photo" : "library");
  if (!permission.granted) return permission.declined ? { cancelled: true } : { refused: permission.canAskAgain ? "again" : "settings" };
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ["images"],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
    exif: false,
  };
  const result = source === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  const asset = result.canceled ? undefined : result.assets[0];
  if (!asset) return { cancelled: true };
  const side = Math.min(asset.width, asset.height);
  const context = ImageManipulator.manipulate(asset.uri);
  if (asset.width !== asset.height) context.crop({ originX: Math.floor((asset.width - side) / 2), originY: Math.floor((asset.height - side) / 2), width: side, height: side });
  if (side > SIDE) context.resize({ width: SIDE, height: SIDE });
  const saved = await (await context.renderAsync()).saveAsync({ compress: QUALITY, format: SaveFormat.JPEG, base64: true });
  return saved.base64 ? { photo: `data:image/jpeg;base64,${saved.base64}` } : { cancelled: true };
}

/** O-04: sends the profile photo to the server (a JPEG, base64, the same checks as album photos). */
export async function uploadProfilePhoto(photo: string, shown: boolean): Promise<void> {
  await api("/v1/me/photo", {
    method: "PUT",
    body: { data: photo.replace(/^data:image\/jpeg;base64,/, ""), shown },
  });
  useAppStore.setState({ photoShown: shown });
}

/** PROF-02: my crews and friends see my photo, or my initials again. */
export async function showProfilePhoto(shown: boolean): Promise<void> {
  await api("/v1/me/photo", { method: "PATCH", body: { shown } });
  useAppStore.setState({ photoShown: shown });
}

async function asDataAddress(url: string): Promise<string> {
  const blob = await (await fetch(url)).blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("photo"));
    reader.readAsDataURL(blob);
  });
}

/**
 * O-04: the photo follows the account. What the server has comes to this phone; at the first link, a
 * photo picked before the account existed goes up when the account has none.
 */
export async function linkProfilePhoto(first: boolean): Promise<void> {
  const { session } = useSession.getState();
  const mine = useAppStore.getState().profilePhoto;
  if (!session || (mine && !first)) return;
  const { photoUrl, photoShown } = await api<{ photoUrl: string | null; photoShown?: boolean }>("/v1/me");
  if (!photoUrl) {
    if (mine) await uploadProfilePhoto(mine, useAppStore.getState().photoShown);
    return;
  }
  const photo = await asDataAddress(photoUrl);
  // The question belongs to the phone the photo was picked on: a new phone does not ask it again.
  if (sessionStillCurrent(session)) useAppStore.setState({ profilePhoto: photo, photoShown: photoShown ?? false, photoAsked: true });
}

export async function removeProfilePhoto(): Promise<void> {
  await api("/v1/me/photo", { method: "DELETE" });
}
