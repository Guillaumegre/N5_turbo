import ExpoModulesCore
import Foundation
import Security

/**
 * The progress backup in the iPhone's Keychain: it needs no account, no sign-in and no network,
 * and iOS keeps it when the app is deleted.
 *
 * One Keychain item: the zlib-compressed backup JSON as its data, and a small summary as its
 * `generic` attribute, so the summary can be read without unpacking the backup.
 */
public class PhoneBackupModule: Module {
  private static let maxBytes = 900_000

  private func baseQuery() -> [String: Any] {
    return [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: "com.guillaumegrl.n5turbo.progress",
      kSecAttrAccount as String: "backup"
    ]
  }

  public func definition() -> ModuleDefinition {
    Name("PhoneBackup")

    /** What the saved backup holds: { savedAt, answers, studied } or null. */
    Function("info") { () -> [String: Any]? in
      var query = self.baseQuery()
      query[kSecReturnAttributes as String] = true
      query[kSecMatchLimit as String] = kSecMatchLimitOne
      var result: CFTypeRef?
      guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
        let attributes = result as? [String: Any],
        let meta = attributes[kSecAttrGeneric as String] as? Data
      else { return nil }
      return (try? JSONSerialization.jsonObject(with: meta)) as? [String: Any]
    }

    /** Saves the backup. False when it is too big or the Keychain refused it. */
    AsyncFunction("save") { (json: String, savedAt: Double, answers: Int, studied: Int) throws -> Bool in
      let packed = try (Data(json.utf8) as NSData).compressed(using: .zlib) as Data
      if packed.count > PhoneBackupModule.maxBytes { return false }
      let summary: [String: Any] = ["savedAt": savedAt, "answers": answers, "studied": studied]
      let values: [String: Any] = [
        kSecValueData as String: packed,
        kSecAttrGeneric as String: try JSONSerialization.data(withJSONObject: summary),
        // Readable while the phone is locked: the app saves as it goes to the background.
        kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlock
      ]
      var status = SecItemUpdate(self.baseQuery() as CFDictionary, values as CFDictionary)
      if status == errSecItemNotFound {
        let item = self.baseQuery().merging(values) { _, new in new }
        status = SecItemAdd(item as CFDictionary, nil)
      }
      return status == errSecSuccess
    }

    /** The backup JSON, or null when there is none. */
    AsyncFunction("load") { () throws -> String? in
      var query = self.baseQuery()
      query[kSecReturnData as String] = true
      query[kSecMatchLimit as String] = kSecMatchLimitOne
      var result: CFTypeRef?
      guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
        let packed = result as? Data
      else { return nil }
      let raw = try (packed as NSData).decompressed(using: .zlib) as Data
      return String(data: raw, encoding: .utf8)
    }

    Function("clear") { () -> Void in
      _ = SecItemDelete(self.baseQuery() as CFDictionary)
    }
  }
}
