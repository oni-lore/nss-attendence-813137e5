export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      attendance: {
        Row: {
          device_hash: string | null
          distance_m: number | null
          flagged: boolean
          id: string
          marked_at: string
          method: Database["public"]["Enums"]["attendance_method"]
          session_id: string
          snr_db: number | null
          student_id: string
        }
        ComputedFields: never
        Insert: {
          device_hash?: string | null
          distance_m?: number | null
          flagged?: boolean
          id?: string
          marked_at?: string
          method?: Database["public"]["Enums"]["attendance_method"]
          session_id: string
          snr_db?: number | null
          student_id: string
        }
        Update: {
          device_hash?: string | null
          distance_m?: number | null
          flagged?: boolean
          id?: string
          marked_at?: string
          method?: Database["public"]["Enums"]["attendance_method"]
          session_id?: string
          snr_db?: number | null
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_student_id_profiles_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_flags: {
        Row: {
          conflicting_student_id: string | null
          created_at: string
          details: string | null
          device_hash: string
          id: string
          reason: string
          resolved: boolean
          session_id: string | null
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          conflicting_student_id?: string | null
          created_at?: string
          details?: string | null
          device_hash: string
          id?: string
          reason: string
          resolved?: boolean
          session_id?: string | null
          student_id: string
          updated_at?: string
        }
        Update: {
          conflicting_student_id?: string | null
          created_at?: string
          details?: string | null
          device_hash?: string
          id?: string
          reason?: string
          resolved?: boolean
          session_id?: string | null
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_flags_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      device_bindings: {
        Row: {
          created_at: string
          device_hash: string
          first_seen_at: string
          id: string
          last_seen_at: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device_hash: string
          first_seen_at?: string
          id?: string
          last_seen_at?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          device_hash?: string
          first_seen_at?: string
          id?: string
          last_seen_at?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      events: {
        Row: {
          created_at: string
          created_by: string
          description: string | null
          event_date: string
          event_type: string
          hours_credit: number
          id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          description?: string | null
          event_date?: string
          event_type?: string
          hours_credit?: number
          id?: string
          title: string
        }
        Update: {
          created_at?: string
          created_by?: string
          description?: string | null
          event_date?: string
          event_type?: string
          hours_credit?: number
          id?: string
          title?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          blood_group: string | null
          created_at: string
          department: string | null
          full_name: string
          id: string
          nss_id: string | null
          phone: string | null
          roll_number: string | null
          updated_at: string
          year_of_study: number | null
        }
        ComputedFields: never
        Insert: {
          blood_group?: string | null
          created_at?: string
          department?: string | null
          full_name?: string
          id: string
          nss_id?: string | null
          phone?: string | null
          roll_number?: string | null
          updated_at?: string
          year_of_study?: number | null
        }
        Update: {
          blood_group?: string | null
          created_at?: string
          department?: string | null
          full_name?: string
          id?: string
          nss_id?: string | null
          phone?: string | null
          roll_number?: string | null
          updated_at?: string
          year_of_study?: number | null
        }
        Relationships: []
      }
      session_secrets: {
        Row: {
          created_at: string
          secret: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          secret: string
          session_id: string
        }
        Update: {
          created_at?: string
          secret?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_secrets_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: true
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      sessions: {
        Row: {
          beacon: string
          beacon_marks: number
          beacon_rotate_every: number
          beacon_rotated_at: string
          chunk_radius_m: number
          closed_at: string | null
          created_at: string
          event_id: string
          id: string
          latitude: number | null
          location_accuracy_m: number | null
          location_updated_at: string | null
          longitude: number | null
          min_snr_db: number
          moderator_id: string
          movement_threshold_m: number
          radius_m: number
          require_location: boolean
          started_at: string
        }
        ComputedFields: never
        Insert: {
          beacon: string
          beacon_marks?: number
          beacon_rotate_every?: number
          beacon_rotated_at?: string
          chunk_radius_m?: number
          closed_at?: string | null
          created_at?: string
          event_id: string
          id?: string
          latitude?: number | null
          location_accuracy_m?: number | null
          location_updated_at?: string | null
          longitude?: number | null
          min_snr_db?: number
          moderator_id: string
          movement_threshold_m?: number
          radius_m?: number
          require_location?: boolean
          started_at?: string
        }
        Update: {
          beacon?: string
          beacon_marks?: number
          beacon_rotate_every?: number
          beacon_rotated_at?: string
          chunk_radius_m?: number
          closed_at?: string | null
          created_at?: string
          event_id?: string
          id?: string
          latitude?: number | null
          location_accuracy_m?: number | null
          location_updated_at?: string | null
          longitude?: number | null
          min_snr_db?: number
          moderator_id?: string
          movement_threshold_m?: number
          radius_m?: number
          require_location?: boolean
          started_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sessions_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      consume_beacon: {
        Args: { _beacon: string; _session_id: string }
        Returns: string
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_staff: { Args: { _user_id: string }; Returns: boolean }
    }
    Enums: {
      app_role: "admin" | "moderator" | "student"
      attendance_method: "ultrasonic" | "proximity" | "manual"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "moderator", "student"],
      attendance_method: ["ultrasonic", "proximity", "manual"],
    },
  },
} as const
