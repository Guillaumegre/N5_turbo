import ExpoModulesCore
import Foundation

/**
 * The progress backup in the user's iCloud key-value store (no account in the app: it follows
 * the Apple ID signed in on the device, and survives deleting the app).
 *
 * The backup JSON is zlib-compressed into one value. Apple allows 1 MB for the whole store,
 * so `save` refuses anything above `maxBytes` and the JS side trims old history and retries.
 */
public class CloudBackupModule: Module {
  private let store = NSUbiquitousKeyValueStore.default
  private var observer: NSObjectProtocol?

  private static let dataKey = "backup"
  private static let metaKey = "backupMeta"
  private static let maxBytes = 900_000

  public func definition() -> ModuleDefinition {
    Name("CloudBackup")

    Events("onRemoteChange")

    OnStartObserving {
      if self.observer != nil { return }
      self.observer = NotificationCenter.default.addObserver(
        forName: NSUbiquitousKeyValueStore.didChangeExternallyNotification,
        object: self.store,
        queue: .main
      ) { [weak self] note in
        let reason = note.userInfo?[NSUbiquitousKeyValueStoreChangeReasonKey] as? Int ?? -1
        self?.sendEvent("onRemoteChange", ["reason": reason])
      }
      self.store.synchronize()
    }

    OnStopObserving {
      if let observer = self.observer {
        NotificationCenter.default.removeObserver(observer)
        self.observer = nil
      }
    }

    /** True when an Apple ID with iCloud is signed in on this device. */
    Function("isAvailable") { () -> Bool in
      return FileManager.default.ubiquityIdentityToken != nil
    }

    /** Asks iCloud for newer values (they arrive through onRemoteChange). */
    Function("refresh") { () -> Bool in
      return self.store.synchronize()
    }

    /** What the saved backup holds, without unpacking it: { savedAt, answers, studied } or null. */
    Function("info") { () -> [String: Any]? in
      return self.store.dictionary(forKey: CloudBackupModule.metaKey)
    }

    /** Saves the backup. Returns its compressed size, or -1 when it is too big for iCloud. */
    AsyncFunction("save") { (json: String, savedAt: Double, answers: Int, studied: Int) throws -> Int in
      guard let raw = json.data(using: .utf8) else { return -1 }
      let packed = try (raw as NSData).compressed(using: .zlib) as Data
      if packed.count > CloudBackupModule.maxBytes { return -1 }
      self.store.set(packed, forKey: CloudBackupModule.dataKey)
      self.store.set(["savedAt": savedAt, "answers": answers, "studied": studied], forKey: CloudBackupModule.metaKey)
      self.store.synchronize()
      return packed.count
    }

    /** The backup JSON, or null when there is none. */
    AsyncFunction("load") { () throws -> String? in
      guard let packed = self.store.data(forKey: CloudBackupModule.dataKey) else { return nil }
      let raw = try (packed as NSData).decompressed(using: .zlib) as Data
      return String(data: raw, encoding: .utf8)
    }
  }
}
