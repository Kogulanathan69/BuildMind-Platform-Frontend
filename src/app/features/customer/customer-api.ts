import { Injectable, inject } from '@angular/core';
import { Observable, Subject, map, tap } from 'rxjs';
import * as z from 'zod/mini';
import { ApiClient } from '../../core/api/api-client';
import { CUSTOMER_CONTRACTS } from './customer.contracts';
import { withKnownType } from './survey/survey-formats';

const projectSchema = z.object({
  id: z.string(),
  name: z.string(),
  projectType: z.nullable(z.string()),
  locationReference: z.nullable(z.string()),
  status: z.string(),
  revision: z.number(),
  createdAtUtc: z.string(),
  updatedAtUtc: z.nullable(z.string()),
});

const projectsSchema = z.array(projectSchema);
const unreadSchema = z.object({ unread: z.number() });
const notificationSchema = z.object({
  id: z.string(),
  title: z.string(),
  body: z.string(),
  kind: z.string(),
  link: z.nullable(z.string()),
  readAtUtc: z.nullable(z.string()),
  createdAtUtc: z.string(),
});
const notificationsSchema = z.object({
  items: z.array(notificationSchema),
  page: z.number(),
  pageSize: z.number(),
  total: z.number(),
});
const markedSchema = z.object({ marked: z.number() });
const notificationPreferencesSchema = z.object({ emailEnabled: z.boolean() });
const profileSchema = z.object({
  id: z.string(),
  email: z.string(),
  fullName: z.nullable(z.unknown()),
  phoneNumber: z.nullable(z.unknown()),
  isActive: z.boolean(),
  createdAtUtc: z.string(),
});
const securitySchema = z.object({
  emailVerified: z.boolean(),
  emailVerifiedAtUtc: z.nullable(z.unknown()),
  verificationPending: z.boolean(),
});
const emptySchema = z.null();
const sessionSchema = z.object({
  sessionId: z.optional(z.nullable(z.string())),
  startedAtUtc: z.optional(z.nullable(z.string())),
  lastRefreshedAtUtc: z.optional(z.nullable(z.string())),
  expiresAtUtc: z.optional(z.nullable(z.string())),
  absoluteExpiresAtUtc: z.optional(z.nullable(z.string())),
  active: z.optional(z.nullable(z.boolean())),
});
const sessionListSchema = z.object({ items: z.optional(z.nullable(z.array(sessionSchema))) });
const securityEventSchema = z.object({
  eventId: z.string(),
  kind: z.string(),
  occurredAtUtc: z.string(),
  detailsJson: z.optional(z.nullable(z.string())),
});
const securityEventsPageSchema = z.object({
  items: z.array(securityEventSchema),
  page: z.number(),
  pageSize: z.number(),
  total: z.number(),
});
const lifecycleSchema = z.object({
  projectId: z.string(),
  stage: z.string(),
  milestones: z.array(
    z.object({ code: z.string(), required: z.boolean(), satisfied: z.boolean() }),
  ),
  nextActions: z.array(z.string()),
  stale: z.object({
    staleGenerationJobs: z.number(),
    stalePlans: z.number(),
    staleReports: z.number(),
    supersededConfirmations: z.number(),
  }),
});
const surveySummarySchema = z.object({
  surveyId: z.optional(z.string()),
  originalFileName: z.optional(z.nullable(z.string())),
  mediaType: z.optional(z.nullable(z.string())),
  byteLength: z.optional(z.number()),
  sha256Hash: z.optional(z.nullable(z.string())),
  status: z.optional(z.nullable(z.string())),
  uploadedAtUtc: z.optional(z.string()),
  completedAtUtc: z.optional(z.nullable(z.string())),
  failureCode: z.optional(z.nullable(z.string())),
  processingAttempts: z.optional(z.number()),
});
const surveyListSchema = z.object({ items: z.optional(z.nullable(z.array(surveySummarySchema))) });
const surveyUploadSchema = z.object({
  status: z.string(),
  surveyId: z.string(),
  uploadedAtUtc: z.string(),
});
export const surveyStatusSchema = z.object({
  surveyId: z.string(),
  status: z.string(),
  stateVersion: z.number(),
  uploadedAtUtc: z.string(),
  completedAtUtc: z.nullable(z.string()),
  failureCode: z.nullable(z.string()),
});
const evidenceSourceSchema = z.object({
  file_id: z.string(),
  page_number: z.nullable(z.number()),
  reference_text: z.nullable(z.string()),
});
const extractedMeasurementSchema = z.object({
  measurement_name: z.string(),
  value: z.nullable(z.number()),
  unit: z.string(),
  confidence: z.nullable(z.number()),
  source: evidenceSourceSchema,
  review_status: z.string(),
});
/** One value read from a survey, with the evidence for it. Nothing here is confirmed by anyone. */
const surveyFieldSchema = z.object({
  key: z.string(),
  value: z.string(),
  number: z.nullish(z.number()),
  unit: z.nullish(z.string()),
  canonical: z.nullish(z.string()),
  original_text: z.string(),
  page_number: z.number(),
  method: z.string(),
  region: z.nullish(z.array(z.number())),
  classification: z.string(),
  evidence: z.optional(z.array(z.string())),
  warnings: z.optional(z.array(z.string())),
});
const reviewedSurveyFieldSchema = z.object({
  key: z.string(),
  fieldIndex: z.nullish(z.number()),
  action: z.string(),
  extractedValue: z.nullish(z.string()),
  value: z.nullish(z.string()),
  unit: z.nullish(z.string()),
  number: z.nullish(z.number()),
  basis: z.string(),
  classification: z.nullish(z.string()),
});
const locationAcknowledgementSchema = z.object({ outcome: z.string(), explanation: z.string() });
const surveyFieldReviewSchema = z.object({
  reviewId: z.string(),
  extractionId: z.string(),
  surveyId: z.string(),
  version: z.number(),
  reviewedBy: z.string(),
  createdAtUtc: z.string(),
  fields: z.array(reviewedSurveyFieldSchema),
  locationAcknowledgement: z.nullish(locationAcknowledgementSchema),
  note: z.nullish(z.string()),
});
const surveyFieldReviewListSchema = z.object({ reviews: z.array(surveyFieldReviewSchema) });
const surveyFieldReviewCreatedSchema = z.object({
  review: surveyFieldReviewSchema,
  notice: z.string(),
});
const projectLocationSchema = z.object({
  pin: z.nullable(
    z.object({
      latitude: z.number(),
      longitude: z.number(),
      localityName: z.string(),
      version: z.number(),
      updatedAtUtc: z.string(),
      source: z.string(),
      verificationStatus: z.string(),
    }),
  ),
});
/** What the drawing on a page shows. Every value is a candidate: nothing here is a measured boundary. */
const drawingDimensionSchema = z.object({
  value: z.nullish(z.number()),
  original_text: z.nullish(z.string()),
  unit: z.nullish(z.string()),
  unit_status: z.string(),
  status: z.string(),
  method: z.string(),
  line: z.optional(z.array(z.number())),
  region: z.nullish(z.array(z.number())),
  length_pt: z.optional(z.number()),
  warnings: z.optional(z.array(z.string())),
});
/**
 * A boundary feature the survey reader found on the drawing (road, lane, gate, wall, fence, neighbour, street line).
 * Everything is a candidate with its page position and the evidence it came from; nothing is confirmed.
 */
const drawingFeatureSchema = z.object({
  id: z.string(),
  kind: z.string(),
  text: z.string(),
  page_number: z.number(),
  method: z.string(),
  region: z.array(z.number()),
  rotation_deg: z.nullish(z.number()),
  confidence: z.string(),
  classification: z.string(),
  evidence: z.string(),
  outline_edge: z.nullish(z.number()),
  edge_distance_pt: z.nullish(z.number()),
  along: z.nullish(z.number()),
  width: z.nullish(z.object({ value: z.number(), unit: z.string(), text: z.string() })),
  line: z.nullish(z.array(z.number())),
  warnings: z.optional(z.array(z.string())),
});
export type DrawingFeature = z.infer<typeof drawingFeatureSchema>;
const surveyDrawingSchema = z.object({
  analysed: z.boolean(),
  page_number: z.number(),
  dimensions: z.array(drawingDimensionSchema),
  scale: z.object({
    stated: z.nullish(z.string()),
    implied_if_metres: z.nullish(z.number()),
    status: z.string(),
    warning: z.nullish(z.string()),
  }),
  outline: z.object({
    status: z.string(),
    reference: z.string(),
    points: z.array(z.array(z.number())),
    edges: z.array(
      z.object({ from: z.number(), to: z.number(), dimension_index: z.nullish(z.number()) }),
    ),
    open_segments: z.array(z.array(z.number())),
    reason: z.nullish(z.string()),
    /** Shapes the customer may choose from when the drawing does not settle which one is the land. */
    candidates: z.optional(
      z.array(z.object({ points: z.array(z.array(z.number())), matches_extent: z.boolean() })),
    ),
    warnings: z.array(z.string()),
  }),
  north: z.object({
    status: z.string(),
    reference: z.string(),
    angle_deg: z.nullish(z.number()),
    axis_deg: z.nullish(z.number()),
    region: z.nullish(z.array(z.number())),
    warning: z.nullish(z.string()),
  }),
  notes: z.optional(z.array(z.string())),
  /** Absent on extractions made before boundary features were read. */
  features: z.optional(z.array(drawingFeatureSchema)),
});
/** A customer's work-in-progress boundary on a survey. `content` is the editor's own document-space draft. */
const boundaryDraftViewSchema = z.object({
  version: z.number(),
  draft: z.nullish(
    z.object({
      extractionId: z.string(),
      updatedAtUtc: z.string(),
      content: z.record(z.string(), z.unknown()),
    }),
  ),
});
const surveyReprocessSchema = z.object({
  surveyId: z.string(),
  status: z.string(),
  reprocessedFrom: z.string(),
  alreadyRunning: z.boolean(),
});
export type SurveyBoundaryDraftView = z.infer<typeof boundaryDraftViewSchema>;
export type SurveyReprocessResult = z.infer<typeof surveyReprocessSchema>;

const locationEvidenceSchema = z.object({
  source: z.string(),
  field: z.string(),
  value: z.string(),
});
const surveyLocationCheckSchema = z.object({
  comparison: z.object({
    outcome: z.string(),
    exactParcel: z.string(),
    reasons: z.array(z.string()),
    evidence: z.array(locationEvidenceSchema),
    distanceMetres: z.nullish(z.number()),
    requiresAcknowledgement: z.boolean(),
    uncertainty: z.array(z.string()),
  }),
  selected: z.nullish(
    z.object({
      localityName: z.string(),
      latitude: z.nullish(z.number()),
      longitude: z.nullish(z.number()),
      origin: z.string(),
    }),
  ),
  acknowledgement: z.nullish(locationAcknowledgementSchema),
});
export const surveyExtractionSchema = z.object({
  extraction: z.nullable(
    z.object({
      createdAtUtc: z.string(),
      extractionId: z.string(),
      method: z.string(),
      outcome: z.string(),
      evidence: z.object({
        extraction_id: z.string(),
        file_id: z.string(),
        status: z.string(),
        measurements: z.array(extractedMeasurementSchema),
        lot_reference: z.nullable(
          z.object({ value: z.string(), source: evidenceSourceSchema, review_status: z.string() }),
        ),
        reported_area: z.nullable(
          z.object({
            value: z.number(),
            unit: z.string(),
            source: evidenceSourceSchema,
            review_status: z.string(),
          }),
        ),
        diagnostics: z.array(z.string()),
        completed_at_utc: z.nullable(z.string()),
        // Absent on extractions made before survey intelligence.
        fields: z.optional(z.array(surveyFieldSchema)),
        not_detected: z.optional(z.array(z.string())),
        coverage: z.optional(z.string()),
        drawing: z.nullish(surveyDrawingSchema),
        pages: z.optional(
          z.array(
            z.object({
              page_number: z.number(),
              width: z.number(),
              height: z.number(),
              text_source: z.string(),
            }),
          ),
        ),
      }),
    }),
  ),
  failureCode: z.nullable(z.string()),
  notice: z.string(),
  processingStatus: z.string(),
  surveyId: z.string(),
});
const surveyReviewSchema = z.object({
  notice: z.string(),
  review: z.object({
    reviewId: z.string(),
    extractionId: z.string(),
    surveyId: z.string(),
    version: z.number(),
    reviewedBy: z.string(),
    createdAtUtc: z.string(),
    measurements: z.array(
      z.object({
        measurementIndex: z.number(),
        measurementName: z.string(),
        action: z.string(),
        valueMetres: z.nullable(z.number()),
        basis: z.string(),
      }),
    ),
    note: z.nullable(z.string()),
  }),
});
const pointSchema = z.object({ x: z.number(), y: z.number() });
const coordinateSystemSchema = z.object({
  type: z.string(),
  unit: z.string(),
  origin: pointSchema,
  xDirection: z.string(),
  yDirection: z.string(),
});
/** develop `PlanningEndpointModule.Land`: present only when a location was provided. */
const landLocationSchema = z.object({
  localityId: z.nullish(z.string()),
  localityName: z.string(),
  latitude: z.nullish(z.number()),
  longitude: z.nullish(z.number()),
  source: z.nullish(z.string()),
  verificationStatus: z.string(),
  verificationProvider: z.nullish(z.string()),
  verifiedAtUtc: z.nullish(z.string()),
});
const reportedAreaSchema = z.object({
  originalValue: z.number(),
  unit: z.string(),
  areaM2: z.nullish(z.number()),
  sourceFileId: z.string(),
  sourcePageNumber: z.nullish(z.number()),
  sourceReferenceText: z.nullish(z.string()),
  reviewStatus: z.string(),
});
const landSchema = z.object({
  location: z.nullish(landLocationSchema),
  reportedArea: z.nullish(reportedAreaSchema),
  landRevisionId: z.string(),
  projectId: z.string(),
  revisionNumber: z.number(),
  exterior: z.array(pointSchema),
  coordinateSystem: coordinateSystemSchema,
  areaM2: z.number(),
  edgeCount: z.number(),
  surveyId: z.nullable(z.string()),
  createdAtUtc: z.string(),
  geometryDigest: z.string(),
  provenance: z.string(),
  /** How the boundary's scale was established; estimated scales are preliminary planning estimates, not measurements. */
  measurementBasis: z.optional(z.nullable(z.string())),
  measurementEstimated: z.optional(z.boolean()),
  measurementNotice: z.optional(z.nullable(z.string())),
});
export const landResponseSchema = z.nullable(landSchema);
const transformPreviewSchema = z.object({
  crs: z.optional(z.unknown()),
  anchor: z.optional(z.unknown()),
  localExterior: z.array(pointSchema),
  geometryDigest: z.optional(z.nullable(z.string())),
  edges: z.optional(z.nullable(z.array(z.unknown()))),
  persisted: z.boolean(),
});
const landValidationSchema = z.object({
  areaM2: z.nullable(z.number()),
  code: z.string(),
  edgeCount: z.nullable(z.number()),
  persisted: z.boolean(),
  valid: z.boolean(),
});
export type LandEdgeRole = 'UNASSIGNED' | 'ROAD_FRONTAGE' | 'SIDE' | 'REAR';

const landEdgeSchema = z.object({
  edgeId: z.string(),
  start: z.array(z.number()),
  end: z.array(z.number()),
  lengthM: z.number(),
  gridBearingDeg: z.number(),
  parentEdgeId: z.nullable(z.string()),
  role: z.string(),
});
const landEdgesSchema = z.object({
  landRevisionId: z.optional(z.string()),
  revisionNumber: z.optional(z.number()),
  geometryDigest: z.optional(z.nullable(z.string())),
  edges: z.optional(z.nullable(z.array(landEdgeSchema))),
  roadFrontageEdges: z.optional(z.number()),
  unassignedEdges: z.optional(z.number()),
  reviewComplete: z.optional(z.boolean()),
  notice: z.optional(z.nullable(z.string())),
});
const countBoundsSchema = z.object({ minimum: z.number(), maximum: z.number() });
export const requirementsCatalogueSchema = z.object({
  version: z.string(),
  schemaVersion: z.string(),
  floorCountBounds: countBoundsSchema,
  rooms: z.array(
    z.object({ roomType: z.string(), bounds: countBoundsSchema, required: z.boolean() }),
  ),
  additionalSpaces: z.array(
    z.object({
      option: z.string(),
      allowsOtherText: z.boolean(),
      otherTextMaximumLength: z.nullable(z.number()),
    }),
  ),
  relationships: z.array(
    z.object({ kind: z.string(), directed: z.boolean(), allowsSelfReference: z.boolean() }),
  ),
  designMethods: z.array(z.string()),
  designMethodPolicyAvailable: z.boolean(),
  designMethodRequired: z.boolean(),
});
const additionalSpaceSchema = z.object({ option: z.string(), otherText: z.nullable(z.string()) });
const relationshipSchema = z.object({
  kind: z.string(),
  sourceRoomType: z.string(),
  targetRoomType: z.string(),
});
const requirementsSchema = z.object({
  revisionId: z.string(),
  projectId: z.string(),
  revisionNumber: z.number(),
  schemaVersion: z.string(),
  catalogueVersion: z.string(),
  floorCount: z.number(),
  groundFloorRooms: z.array(z.object({ count: z.number(), roomType: z.string() })),
  additionalSpaces: z.array(additionalSpaceSchema),
  relationships: z.array(relationshipSchema),
  designMethod: z.nullable(z.string()),
  createdAtUtc: z.string(),
});
export const requirementsResponseSchema = z.nullable(requirementsSchema);
const planPointSchema = z.object({ x: z.number(), y: z.number() });
const planGeometrySchema = z.object({
  schemaVersion: z.string(),
  projectId: z.string(),
  planId: z.string(),
  landRevisionId: z.string(),
  requirementsRevisionId: z.string(),
  coordinateSystem: coordinateSystemSchema,
  floors: z.array(
    z.object({
      id: z.string(),
      level: z.number(),
      rooms: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          type: z.string(),
          polygon: z.array(planPointSchema),
          wallIds: z.array(z.string()),
        }),
      ),
      walls: z.array(
        z.object({
          id: z.string(),
          start: planPointSchema,
          end: planPointSchema,
          thickness: z.number(),
        }),
      ),
      openings: z.array(
        z.object({
          id: z.string(),
          offset: z.number(),
          type: z.string(),
          wallId: z.string(),
          width: z.number(),
        }),
      ),
    }),
  ),
});
const candidateSchema = z.object({
  candidateId: z.string(),
  diversitySignature: z.string(),
  geometry: planGeometrySchema,
  geometryHash: z.string(),
  metrics: z.object({
    floorAreaM2: z.number(),
    footprintAreaM2: z.number(),
    roomCount: z.number(),
  }),
  ordinal: z.number(),
  rank: z.number(),
  validation: z.object({
    diagnostics: z.array(z.object({ code: z.string(), message: z.string(), severity: z.string() })),
    geometryValid: z.boolean(),
    hasBlockingIssues: z.boolean(),
    regulatoryEvidenceStatus: z.string(),
    requirementsMatch: z.boolean(),
    validationId: z.string(),
    validatorVersion: z.string(),
  }),
});
const generationJobSchema = z.object({
  jobId: z.string(),
  projectId: z.string(),
  status: z.string(),
  outcome: z.string(),
  reasonCode: z.nullable(z.unknown()),
  algorithmVersion: z.string(),
  evidenceMode: z.string(),
  evidencePackId: z.nullable(z.unknown()),
  seed: z.number(),
  landRevisionId: z.string(),
  requirementsRevisionId: z.string(),
  createdAtUtc: z.string(),
  completedAtUtc: z.string(),
  diagnostics: z.array(z.object({ code: z.string(), severity: z.string(), message: z.string() })),
  notice: z.string(),
  candidates: z.array(candidateSchema),
});
const generationJobListSchema = z.object({
  items: z.array(
    z.object({
      jobId: z.string(),
      status: z.string(),
      outcome: z.nullable(z.string()),
      algorithmVersion: z.nullable(z.string()),
      landRevisionId: z.string(),
      requirementsRevisionId: z.string(),
      createdAtUtc: z.string(),
    }),
  ),
});
export type GenerationJobSummary = z.infer<typeof generationJobListSchema>['items'][number];
export const selectedPlanSchema = z.object({
  planId: z.string(),
  projectId: z.string(),
  revisionId: z.string(),
  versionNumber: z.number(),
  geometryHash: z.string(),
  landRevisionId: z.string(),
  requirementsRevisionId: z.string(),
  validation: z.object({
    validationId: z.string(),
    validatorVersion: z.string(),
    geometryHash: z.string(),
    geometryValid: z.boolean(),
    requirementsMatch: z.boolean(),
    regulatoryEvidenceStatus: z.string(),
    hasBlockingIssues: z.boolean(),
    validatedAtUtc: z.string(),
  }),
  createdAtUtc: z.string(),
  changeSummary: z.string(),
  notice: z.string(),
});
const confirmationSummaryFields = {
  confirmationId: z.string(),
  confirmedRevisionId: z.string(),
  geometryHash: z.string(),
  validationId: z.string(),
  confirmedAtUtc: z.string(),
  warningAcknowledgement: z.boolean(),
};
const confirmationSchema = z.object({
  ...confirmationSummaryFields,
  projectId: z.string(),
  planId: z.string(),
  publication: z.string(),
  notice: z.string(),
});
const currencySchema = z.object({ current: z.boolean(), reasons: z.array(z.string()) });

const planSchema = z.object({
  planId: z.string(),
  projectId: z.string(),
  revisionId: z.string(),
  versionNumber: z.number(),
  geometryHash: z.string(),
  landRevisionId: z.string(),
  requirementsRevisionId: z.string(),
  geometry: planGeometrySchema,
  validation: z.object({
    validationId: z.string(),
    validatorVersion: z.string(),
    geometryHash: z.string(),
    geometryValid: z.boolean(),
    requirementsMatch: z.boolean(),
    regulatoryEvidenceStatus: z.string(),
    hasBlockingIssues: z.boolean(),
    validatedAtUtc: z.string(),
  }),
  confirmation: z.nullable(z.object(confirmationSummaryFields)),
  createdAtUtc: z.string(),
  changeSummary: z.nullable(z.string()),
  notice: z.string(),
});
export const subscriptionPlanSchema = z.object({
  code: z.string(),
  name: z.string(),
  currency: z.string(),
  priceLkr: z.number(),
  reportCredits: z.nullable(z.number()),
  durationDays: z.nullable(z.number()),
  description: z.string(),
});
const subscriptionPlansSchema = z.object({ plans: z.array(subscriptionPlanSchema) });
export const entitlementSchema = z.object({
  entitlementId: z.nullable(z.string()),
  userId: z.string(),
  planCode: z.string(),
  status: z.string(),
  remainingReportCredits: z.nullable(z.number()),
  unlimited: z.boolean(),
  validFromUtc: z.nullable(z.string()),
  expiresAtUtc: z.nullable(z.string()),
  paymentReference: z.nullable(z.string()),
  enforcingReportDownloadGate: z.boolean(),
});
export const feasibilitySchema = z.object({
  schemaVersion: z.string(),
  projectId: z.string(),
  landRevisionId: z.string(),
  requirementsRevisionId: z.string(),
  status: z.string(),
  landAreaM2: z.nullable(z.number()),
  buildableAreaM2: z.nullable(z.number()),
  requiredAreaM2: z.nullable(z.number()),
  regulatoryEvidenceStatus: z.string(),
  ruleSetVersion: z.nullable(z.string()),
  feasibilityPolicyVersion: z.string(),
  diagnostics: z.array(z.object({ code: z.string(), severity: z.string(), message: z.string() })),
  persisted: z.boolean(),
  notice: z.string(),
});
const capacityChoiceSchema = z.object({ roomType: z.string(), count: z.number() });
/** A dry run of the layout engine: only this can say a programme is drawable. */
export const layoutCheckSchema = z.object({
  geometry: z.string(),
  layouts: z.number(),
  reasonCode: z.nullable(z.string()),
  alternatives: z.array(
    z.object({
      kind: z.string(),
      summary: z.string(),
      floorCount: z.number(),
      rooms: z.array(capacityChoiceSchema),
      additionalSpaces: z.array(z.string()),
      requiredAreaM2: z.nullable(z.number()),
    }),
  ),
});
/** What the customer may still add to an unsaved selection, on the confirmed land (server-evaluated). */
export const capacitySchema = z.object({
  status: z.string(),
  floorCount: z.number(),
  landAreaM2: z.nullable(z.number()),
  buildableAreaM2: z.nullable(z.number()),
  requiredAreaM2: z.nullable(z.number()),
  requiredTotalM2: z.nullable(z.number()),
  availableTotalM2: z.nullable(z.number()),
  remainingAreaM2: z.nullable(z.number()),
  limitingFloor: z.nullable(z.number()),
  regulatoryEvidenceStatus: z.string(),
  ruleSetVersion: z.nullable(z.string()),
  syntheticConstraints: z.boolean(),
  policyLabel: z.string(),
  landMeasurementBasis: z.optional(z.nullable(z.string())),
  landMeasurementEstimated: z.optional(z.boolean()),
  rooms: z.array(
    z.object({
      roomType: z.string(),
      count: z.number(),
      minimum: z.number(),
      maximum: z.number(),
      maxFeasible: z.number(),
      canAdd: z.boolean(),
      supported: z.boolean(),
      reasonCode: z.nullable(z.string()),
    }),
  ),
  spaces: z.array(
    z.object({
      option: z.string(),
      selected: z.boolean(),
      canAdd: z.boolean(),
      areaEstimated: z.boolean(),
      reasonCode: z.nullable(z.string()),
    }),
  ),
  floors: z.array(
    z.object({ floorCount: z.number(), feasible: z.boolean(), reasonCode: z.nullable(z.string()) }),
  ),
  dependencies: z.array(
    z.object({ roomType: z.string(), code: z.string(), minimumFloors: z.number() }),
  ),
  unsupportedRoomTypes: z.array(z.string()),
  alternatives: z.array(
    z.object({
      kind: z.string(),
      summary: z.string(),
      floorCount: z.number(),
      rooms: z.array(capacityChoiceSchema),
      additionalSpaces: z.array(z.string()),
      requiredAreaM2: z.nullable(z.number()),
    }),
  ),
  persisted: z.boolean(),
  notice: z.string(),
});
export const comparisonSchema = z.object({
  schemaVersion: z.string(),
  jobId: z.string(),
  projectId: z.string(),
  landRevisionId: z.string(),
  requirementsRevisionId: z.string(),
  alternatives: z.array(
    z.object({
      alternativeId: z.string(),
      supportedAreaM2: z.number(),
      totalFloorAreaM2: z.number(),
      roomCount: z.number(),
      wallCount: z.number(),
      openingCount: z.number(),
      roomBreakdown: z.array(
        z.object({ roomType: z.string(), count: z.number(), totalAreaM2: z.number() }),
      ),
    }),
  ),
  notice: z.string(),
});
export const editCandidateSchema = z.object({
  baseRevisionId: z.string(),
  candidateGeometry: planGeometrySchema,
  candidateId: z.string(),
  createdAtUtc: z.string(),
  diagnostics: z.array(z.unknown()),
  expiresAtUtc: z.string(),
  geometryHash: z.string(),
  planId: z.string(),
  projectId: z.string(),
  validation: z.object({
    geometryHash: z.string(),
    geometryValid: z.boolean(),
    hasBlockingIssues: z.boolean(),
    regulatoryEvidenceStatus: z.string(),
    requirementsMatch: z.boolean(),
    validatedAtUtc: z.string(),
    validationId: z.string(),
    validatorVersion: z.string(),
  }),
});
const candidateResultSchema = z.object({
  candidateId: z.string(),
  planId: z.string(),
  projectId: z.string(),
  status: z.string(),
  revision: z.nullable(z.unknown()),
});
const revisionSchema = z.object({
  changeSummary: z.nullable(z.string()),
  createdAtUtc: z.string(),
  createdBy: z.string(),
  geometryHash: z.string(),
  geometrySchemaVersion: z.string(),
  landRevisionId: z.string(),
  parentRevisionId: z.nullable(z.string()),
  requirementsRevisionId: z.string(),
  revisionId: z.string(),
  validationId: z.string(),
  versionNumber: z.number(),
});
const revisionListSchema = z.object({
  nextCursor: z.nullable(z.unknown()),
  revisions: z.array(revisionSchema),
});
const reportsSchema = z.object({
  reports: z.array(
    z.object({
      reportId: z.string(),
      status: z.string(),
      planId: z.string(),
      planRevisionId: z.string(),
      confirmationId: z.string(),
      requestedAtUtc: z.string(),
      completedAtUtc: z.string(),
      failureCode: z.nullable(z.unknown()),
    }),
  ),
});
const reportCreateSchema = z.object({
  reportId: z.string(),
  projectId: z.string(),
  status: z.string(),
  stateVersion: z.number(),
  existing: z.boolean(),
  notice: z.string(),
});
const architectsSchema = z.object({
  architects: z.array(
    z.object({ displayName: z.string(), recipientId: z.string(), verificationStatus: z.string() }),
  ),
  notice: z.string(),
});
const architectRequestsSchema = z.object({
  requests: z.array(
    z.object({
      requestId: z.string(),
      projectId: z.string(),
      recipientId: z.string(),
      reportId: z.string(),
      documentIds: z.array(z.unknown()),
      policyVersion: z.string(),
      consentedAtUtc: z.string(),
      requestedAtUtc: z.string(),
      stateVersion: z.number(),
      status: z.string(),
      withdrawnAtUtc: z.nullable(z.unknown()),
      delivery: z.string(),
    }),
  ),
});
const assistantTurnSchema = z.object({
  kind: z.enum(['reply', 'proposal', 'fallback']),
  mode: z.optional(z.string()),
  model: z.optional(z.string()),
  intent: z.optional(z.string()),
  reply: z.optional(z.string()),
  reason: z.optional(z.string()),
  options: z.optional(z.array(z.object({ label: z.string(), send: z.string() }))),
  roomName: z.optional(z.nullable(z.string())),
  proposalSource: z.optional(z.string()),
  candidate: z.optional(z.looseObject({ geometryJson: z.string() })),
});
const voiceStatusSchema = z.object({
  transcription: z.object({
    available: z.boolean(),
    model: z.nullish(z.string()),
    reason: z.nullish(z.string()),
    maxSeconds: z.number(),
    maxBytes: z.number(),
  }),
  speech: z.object({
    available: z.boolean(),
    model: z.nullish(z.string()),
    reason: z.nullish(z.string()),
    voices: z.array(z.string()),
    defaultVoice: z.string(),
    maxChars: z.number(),
  }),
  disclosure: z.string(),
});
const transcriptSchema = z.object({ text: z.string(), model: z.optional(z.string()) });
/** Voice without an open project is account-level; with one, the server also checks ownership. */
const assistantRoot = (projectId: string) =>
  projectId ? `api/v1/projects/${encodeURIComponent(projectId)}/assistant` : 'api/v1/assistant';
const pageAnswerSchema = z.object({
  kind: z.enum(['reply', 'fallback']),
  reply: z.optional(z.string()),
  options: z.optional(z.array(z.object({ label: z.string(), send: z.string() }))),
  model: z.optional(z.nullable(z.string())),
  reason: z.optional(z.nullable(z.string())),
  planVersion: z.optional(z.nullable(z.number())),
});
export type PageAnswer = z.infer<typeof pageAnswerSchema>;
export interface PageQuestion {
  readonly message: string;
  readonly page: string;
  readonly projectId?: string;
  readonly planId?: string;
  readonly language?: 'en' | 'ta' | 'tanglish';
  readonly history: readonly { readonly role: 'user' | 'assistant'; readonly text: string }[];
}
const assistantStatusSchema = z.object({
  available: z.boolean(),
  mode: z.string(),
  model: z.optional(z.nullable(z.string())),
  reason: z.optional(z.nullable(z.string())),
});
const aiEditProposalSchema = z.object({
  candidate: z.object({
    candidateId: z.string(),
    projectId: z.string(),
    planId: z.string(),
    baseRevisionId: z.string(),
    geometryJson: z.string(),
    geometryHash: z.string(),
    validation: z.object({
      validationId: z.string(),
      validatorVersion: z.string(),
      geometryHash: z.string(),
      geometryValid: z.boolean(),
      requirementsMatch: z.boolean(),
      regulatoryEvidenceStatus: z.string(),
      hasBlockingIssues: z.boolean(),
      validatedAtUtc: z.string(),
    }),
    createdAtUtc: z.string(),
    expiresAtUtc: z.string(),
  }),
  proposalSource: z.string(),
  applied: z.boolean(),
  proposedCommand: z.object({
    commandType: z.string(),
    targetId: z.string(),
    payload: z.object({
      scaleX: z.number(),
      scaleY: z.number(),
      anchorX: z.number(),
      anchorY: z.number(),
    }),
  }),
  notice: z.string(),
});

export type ProjectSummary = z.infer<typeof projectSchema>;
export type CustomerProfile = z.infer<typeof profileSchema>;
export type SecurityStatus = z.infer<typeof securitySchema>;
export type AccountSession = z.infer<typeof sessionSchema>;
export type SecurityEvent = z.infer<typeof securityEventSchema>;
export type CustomerNotification = z.infer<typeof notificationSchema>;
export type NotificationPreferences = z.infer<typeof notificationPreferencesSchema>;
export type ProjectLifecycle = z.infer<typeof lifecycleSchema>;
export type SurveySummary = z.infer<typeof surveySummarySchema>;
export type SurveyStatus = z.infer<typeof surveyStatusSchema>;
export type SurveyUpload = z.infer<typeof surveyUploadSchema>;
export type SurveyExtraction = z.infer<typeof surveyExtractionSchema>;
export type SurveyField = z.infer<typeof surveyFieldSchema>;
export type SurveyFieldReview = z.infer<typeof surveyFieldReviewSchema>;
export type SurveyDrawing = z.infer<typeof surveyDrawingSchema>;
export type SurveyLocationCheck = z.infer<typeof surveyLocationCheckSchema>;
export type ProjectLocationPin = NonNullable<z.infer<typeof projectLocationSchema>['pin']>;
export interface SurveyFieldDecision {
  readonly key: string;
  readonly fieldIndex: number | null;
  readonly action: 'CONFIRM' | 'CORRECT' | 'REJECT' | 'SUPPLY';
  readonly value?: string;
  readonly acknowledgeConflict?: boolean;
}
export interface SurveyReviewDecision {
  readonly measurementIndex: number;
  readonly action: 'CONFIRM' | 'CORRECT' | 'REJECT';
  readonly correctedValue?: number;
  readonly correctedUnit?: 'm' | 'ft';
}
export type LandGeometry = z.infer<typeof landSchema>;
export type SavedLandLocation = z.infer<typeof landLocationSchema>;
export type ReportedLandArea = z.infer<typeof reportedAreaSchema>;

/** develop `LandLocationHttpInput`. Only `UserSelected` or `SurveyDocument`; never verified by the client. */
export interface LandLocationInput {
  readonly localityName: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly source: 'UserSelected' | 'SurveyDocument';
}

/** Optional parts of `PutLandHttpRequest` that a replace carries over or adds. */
export interface LandReplaceExtras {
  readonly surveyId?: string | null;
  readonly location?: LandLocationInput;
  /** VERIFIED_DISTANCES, ESTIMATED_FROM_REPORTED_AREA or ESTIMATED_FROM_STATED_SCALE; omitted when not stated. */
  readonly measurementBasis?: string | null;
  readonly reportedArea?: {
    readonly originalValue: number;
    readonly unit: string;
    readonly sourceFileId: string;
    readonly sourcePageNumber?: number | null;
    readonly sourceReferenceText?: string | null;
    readonly reviewStatus?: string;
  };
}
export type LandEdge = z.infer<typeof landEdgeSchema>;
export type LandTransformPreview = z.infer<typeof transformPreviewSchema>;

/** WGS84 longitude/latitude ring as the backend georeference input (x = longitude, y = latitude). */
export function georeferenceOf(lngLat: readonly { lng: number; lat: number }[]) {
  return {
    sourceCrs: 'EPSG:4326',
    sourceExterior: lngLat.map((p) => ({ x: p.lng, y: p.lat })),
  };
}

/** The saved location of a land revision as PUT input, or undefined when there is none. */
export function locationInputOf(land: LandGeometry): LandLocationInput | undefined {
  const l = land.location;
  if (
    !l ||
    !l.localityName ||
    typeof l.latitude !== 'number' ||
    typeof l.longitude !== 'number' ||
    (l.source !== 'UserSelected' && l.source !== 'SurveyDocument')
  )
    return undefined;
  return {
    localityName: l.localityName,
    latitude: l.latitude,
    longitude: l.longitude,
    source: l.source,
  };
}
export type RequirementsSnapshot = z.infer<typeof requirementsSchema>;
export type RequirementsCatalogue = z.infer<typeof requirementsCatalogueSchema>;
export interface SaveRequirementsInput {
  readonly expectedRevisionId: string | null;
  readonly catalogueVersion: string;
  readonly floorCount: number;
  readonly groundFloorRooms: readonly { count: number; roomType: string }[];
  readonly additionalSpaces: readonly { option: string; otherText: string | null }[];
  readonly relationships: readonly {
    kind: string;
    sourceRoomType: string;
    targetRoomType: string;
  }[];
  readonly designMethod: string | null;
}
export type GenerationJob = z.infer<typeof generationJobSchema>;
export type LayoutCandidate = z.infer<typeof candidateSchema>;
export type ProjectPlan = z.infer<typeof planSchema>;
export type SubscriptionPlan = z.infer<typeof subscriptionPlanSchema>;
export type Entitlement = z.infer<typeof entitlementSchema>;
export type Feasibility = z.infer<typeof feasibilitySchema>;
export type Capacity = z.infer<typeof capacitySchema>;
export type CapacityAlternative = Capacity['alternatives'][number];
export type LayoutSelection = Parameters<CustomerApi['previewFeasibility']>[1];
export type LayoutCheckAnswer = z.infer<typeof layoutCheckSchema>;
export type AlternativeComparison = z.infer<typeof comparisonSchema>;
export type PlanGeometry = z.infer<typeof planGeometrySchema>;
export type SelectedPlan = z.infer<typeof selectedPlanSchema>;
export type EditCandidate = z.infer<typeof editCandidateSchema>;
export type PlanRevision = z.infer<typeof revisionSchema>;
export type ProjectReport = z.infer<typeof reportsSchema>['reports'][number];
export type ArchitectDirectoryEntry = z.infer<typeof architectsSchema>['architects'][number];
export type ArchitectRequest = z.infer<typeof architectRequestsSchema>['requests'][number];
export type AiEditProposal = z.infer<typeof aiEditProposalSchema>;
/** One turn of the conversational assistant: a reply, a validated proposal, or a notice that the rule-based fallback applies. */
export type AssistantTurn = z.infer<typeof assistantTurnSchema>;
export type VoiceStatusView = z.infer<typeof voiceStatusSchema>;
/** Whether the language model is really reachable, as checked by the server (never the key). */
export type AssistantStatus = z.infer<typeof assistantStatusSchema>;
export interface AssistantTurnRequest {
  readonly expectedBaseRevisionId: string;
  readonly message: string;
  readonly selectedRoomId?: string | null;
  /** The open (unapplied) proposal, so questions about its effect are answered from the server's own measurements. */
  readonly candidateId?: string | null;
  /** The reply language the customer chose; omitted to follow their message. */
  readonly language?: 'en' | 'ta' | 'tanglish';
  /** Presentation and viva questions: answers only, never a proposal. */
  readonly readOnly?: boolean;
  readonly history: readonly { readonly role: 'user' | 'assistant'; readonly text: string }[];
}

export interface CreateProjectInput {
  readonly name: string;
  readonly projectType: string;
  readonly locationReference: string | null;
}

const landOrientationSchema = z.object({
  landRevisionId: z.string(),
  northBearingDeg: z.nullish(z.number()),
  source: z.nullish(z.string()),
});
export type LandOrientation = z.infer<typeof landOrientationSchema>;
export type NorthSource = 'SURVEY_ARROW' | 'CUSTOMER_DECLARED';

const landGatesSchema = z.object({
  landRevisionId: z.string(),
  edgeIds: z.array(z.string()),
});
export type LandGates = z.infer<typeof landGatesSchema>;

@Injectable({ providedIn: 'root' })
export class CustomerApi {
  private readonly api = inject(ApiClient);
  /** Fires after notifications are marked read, so the shell can refresh the unread badge. */
  readonly notificationsChanged = new Subject<void>();

  listProjects(): Observable<readonly ProjectSummary[]> {
    return this.api.get('api/v1/projects', projectsSchema, {
      contractId: CUSTOMER_CONTRACTS.projectsList.id,
    });
  }

  createProject(input: CreateProjectInput): Observable<ProjectSummary> {
    return this.api.post('api/v1/projects', input, projectSchema, {
      contractId: CUSTOMER_CONTRACTS.projectsCreate.id,
    });
  }

  getProject(id: string): Observable<ProjectSummary> {
    return this.api.get(`api/v1/projects/${encodeURIComponent(id)}`, projectSchema, {
      contractId: CUSTOMER_CONTRACTS.projectDetail.id,
    });
  }

  updateProject(
    id: string,
    input: CreateProjectInput,
    revision: number,
  ): Observable<ProjectSummary> {
    return this.api.patch(
      `api/v1/projects/${encodeURIComponent(id)}`,
      { ...input, revision },
      projectSchema,
      { contractId: CUSTOMER_CONTRACTS.projectUpdate.id },
    );
  }

  getProjectLifecycle(projectId: string): Observable<ProjectLifecycle> {
    return this.api.get(
      `api/v1/projects/${encodeURIComponent(projectId)}/lifecycle`,
      lifecycleSchema,
      {
        contractId: CUSTOMER_CONTRACTS.projectLifecycle.id,
      },
    );
  }

  unreadNotifications(): Observable<number> {
    return this.api
      .get('api/v1/notifications/unread-count', unreadSchema, {
        contractId: CUSTOMER_CONTRACTS.notificationsUnread.id,
        skipGlobalLoading: true,
      })
      .pipe(
        (source) =>
          new Observable<number>((subscriber) =>
            source.subscribe({
              next: (value) => subscriber.next(value.unread),
              error: (error: unknown) => subscriber.error(error),
              complete: () => subscriber.complete(),
            }),
          ),
      );
  }

  listNotifications(page = 1, pageSize = 20): Observable<z.infer<typeof notificationsSchema>> {
    return this.api.get('api/v1/notifications', notificationsSchema, {
      contractId: CUSTOMER_CONTRACTS.notificationsList.id,
      params: { page, pageSize },
    });
  }

  markNotificationRead(notificationId: string): Observable<void> {
    return this.api
      .post(`api/v1/notifications/${encodeURIComponent(notificationId)}/read`, {}, emptySchema, {
        contractId: CUSTOMER_CONTRACTS.notificationRead.id,
      })
      .pipe(
        map(() => undefined),
        tap(() => this.notificationsChanged.next()),
      );
  }

  markAllNotificationsRead(): Observable<number> {
    return this.api
      .post('api/v1/notifications/read-all', {}, markedSchema, {
        contractId: CUSTOMER_CONTRACTS.notificationsReadAll.id,
      })
      .pipe(
        map((value) => value.marked),
        tap(() => this.notificationsChanged.next()),
      );
  }

  getNotificationPreferences(): Observable<NotificationPreferences> {
    return this.api.get('api/v1/users/me/notification-preferences', notificationPreferencesSchema, {
      contractId: CUSTOMER_CONTRACTS.notificationPreferencesGet.id,
    });
  }

  updateNotificationPreferences(emailEnabled: boolean): Observable<NotificationPreferences> {
    return this.api.put(
      'api/v1/users/me/notification-preferences',
      { emailEnabled },
      notificationPreferencesSchema,
      {
        contractId: CUSTOMER_CONTRACTS.notificationPreferencesUpdate.id,
      },
    );
  }

  getProfile(): Observable<CustomerProfile> {
    return this.api.get('api/v1/users/me', profileSchema, {
      contractId: CUSTOMER_CONTRACTS.profileGet.id,
    });
  }

  updateProfile(fullName: string, phoneNumber: string | null): Observable<CustomerProfile> {
    return this.api.put('api/v1/users/me', { fullName, phoneNumber }, profileSchema, {
      contractId: CUSTOMER_CONTRACTS.profileUpdate.id,
    });
  }

  getSecurity(): Observable<SecurityStatus> {
    return this.api.get('api/v1/users/me/security', securitySchema, {
      contractId: CUSTOMER_CONTRACTS.securityGet.id,
    });
  }

  requestEmailVerification(): Observable<void> {
    return this.api
      .post('api/v1/users/me/email-verification', {}, emptySchema, {
        contractId: CUSTOMER_CONTRACTS.verificationRequest.id,
      })
      .pipe(map(() => undefined));
  }

  confirmEmailVerification(code: string): Observable<void> {
    return this.api
      .post('api/v1/users/me/email-verification/confirm', { code }, emptySchema, {
        contractId: CUSTOMER_CONTRACTS.verificationConfirm.id,
      })
      .pipe(map(() => undefined));
  }

  changePassword(currentPassword: string, newPassword: string): Observable<void> {
    return this.api
      .post(
        'api/v1/users/me/password',
        { currentPassword, newPassword, confirmPassword: newPassword },
        emptySchema,
        { contractId: CUSTOMER_CONTRACTS.passwordChange.id },
      )
      .pipe(
        (source) =>
          new Observable<void>((subscriber) =>
            source.subscribe({
              next: () => subscriber.next(),
              error: (error: unknown) => subscriber.error(error),
              complete: () => subscriber.complete(),
            }),
          ),
      );
  }

  listSessions(): Observable<readonly AccountSession[]> {
    return this.api
      .get('api/v1/users/me/sessions', sessionListSchema, {
        contractId: CUSTOMER_CONTRACTS.sessionsList.id,
      })
      .pipe(map((result) => result.items ?? []));
  }

  revokeSession(sessionId: string): Observable<void> {
    return this.api
      .delete(`api/v1/users/me/sessions/${encodeURIComponent(sessionId)}`, emptySchema, {
        contractId: CUSTOMER_CONTRACTS.sessionRevoke.id,
      })
      .pipe(map(() => undefined));
  }

  listSecurityEvents(): Observable<readonly SecurityEvent[]> {
    return this.api
      .get('api/v1/users/me/security-events', securityEventsPageSchema, {
        contractId: CUSTOMER_CONTRACTS.securityEvents.id,
        params: { page: 1, pageSize: 20 },
      })
      .pipe(map((page) => page.items));
  }

  listSurveys(projectId: string): Observable<readonly SurveySummary[]> {
    return this.api
      .get(`api/v1/projects/${encodeURIComponent(projectId)}/surveys`, surveyListSchema, {
        contractId: CUSTOMER_CONTRACTS.surveysList.id,
      })
      .pipe(map((result) => result.items ?? []));
  }

  uploadSurvey(projectId: string, file: File): Observable<SurveyUpload> {
    const body = new FormData();
    const upload = withKnownType(file);
    body.append('file', upload, upload.name);
    return this.api.post(
      `api/v1/projects/${encodeURIComponent(projectId)}/surveys`,
      body,
      surveyUploadSchema,
      { contractId: CUSTOMER_CONTRACTS.surveyUpload.id, timeoutMs: 30_000 },
    );
  }

  getSurveyStatus(projectId: string, surveyId: string): Observable<SurveyStatus> {
    return this.api.get(
      `api/v1/projects/${encodeURIComponent(projectId)}/surveys/${encodeURIComponent(surveyId)}`,
      surveyStatusSchema,
      { contractId: CUSTOMER_CONTRACTS.surveyStatus.id },
    );
  }

  getSurveyExtraction(projectId: string, surveyId: string): Observable<SurveyExtraction> {
    return this.api.get(
      `api/v1/projects/${encodeURIComponent(projectId)}/surveys/${encodeURIComponent(surveyId)}/extraction`,
      surveyExtractionSchema,
      { contractId: CUSTOMER_CONTRACTS.surveyExtraction.id },
    );
  }

  getSurveyFile(projectId: string, surveyId: string): Observable<Blob> {
    return this.api.getBlob(
      `api/v1/projects/${encodeURIComponent(projectId)}/surveys/${encodeURIComponent(surveyId)}/file`,
      { contractId: CUSTOMER_CONTRACTS.surveyFile.id, timeoutMs: 30_000 },
    );
  }

  /** One page of the survey as an image, rendered by the server for this project's owner only. */
  getSurveyPageImage(projectId: string, surveyId: string, page: number): Observable<Blob> {
    return this.api.getBlob(
      `api/v1/projects/${encodeURIComponent(projectId)}/surveys/${encodeURIComponent(surveyId)}/pages/${page}`,
      { contractId: CUSTOMER_CONTRACTS.surveyPageImage.id, timeoutMs: 30_000 },
    );
  }

  getSurveyBoundaryDraft(projectId: string, surveyId: string) {
    return this.api.get(
      `api/v1/projects/${encodeURIComponent(projectId)}/surveys/${encodeURIComponent(surveyId)}/boundary-draft`,
      boundaryDraftViewSchema,
      { contractId: CUSTOMER_CONTRACTS.surveyBoundaryDraftGet.id },
    );
  }

  saveSurveyBoundaryDraft(
    projectId: string,
    surveyId: string,
    body: {
      readonly extractionId: string;
      readonly expectedVersion: number;
      readonly draft: Record<string, unknown>;
    },
  ) {
    return this.api.put(
      `api/v1/projects/${encodeURIComponent(projectId)}/surveys/${encodeURIComponent(surveyId)}/boundary-draft`,
      body,
      boundaryDraftViewSchema,
      { contractId: CUSTOMER_CONTRACTS.surveyBoundaryDraftSave.id },
    );
  }

  discardSurveyBoundaryDraft(projectId: string, surveyId: string, expectedVersion: number) {
    return this.api.delete(
      `api/v1/projects/${encodeURIComponent(projectId)}/surveys/${encodeURIComponent(surveyId)}/boundary-draft?expectedVersion=${expectedVersion}`,
      boundaryDraftViewSchema,
      { contractId: CUSTOMER_CONTRACTS.surveyBoundaryDraftDiscard.id },
    );
  }

  /** Runs the latest engine on the stored original as a new survey; the original and its reviews are untouched. */
  reprocessSurvey(projectId: string, surveyId: string) {
    return this.api.post(
      `api/v1/projects/${encodeURIComponent(projectId)}/surveys/${encodeURIComponent(surveyId)}/reprocess`,
      {},
      surveyReprocessSchema,
      { contractId: CUSTOMER_CONTRACTS.surveyReprocess.id },
    );
  }

  /** How the saved location compares with the survey's stated place. Read only. */
  getSurveyLocationCheck(projectId: string, surveyId: string) {
    return this.api.get(
      `api/v1/projects/${encodeURIComponent(projectId)}/surveys/${encodeURIComponent(surveyId)}/location-check`,
      surveyLocationCheckSchema,
      { contractId: CUSTOMER_CONTRACTS.surveyLocationCheck.id },
    );
  }

  listSurveyReviews(projectId: string, surveyId: string) {
    return this.api.get(
      `api/v1/projects/${encodeURIComponent(projectId)}/surveys/${encodeURIComponent(surveyId)}/extraction/reviews`,
      z.object({ reviews: z.array(z.object({ version: z.number() })) }),
      { contractId: CUSTOMER_CONTRACTS.surveyReviewList.id },
    );
  }

  submitSurveyReview(
    projectId: string,
    surveyId: string,
    extractionId: string,
    expectedVersion: number,
    decisions: readonly SurveyReviewDecision[],
    note: string | null,
  ) {
    return this.api.post(
      `api/v1/projects/${encodeURIComponent(projectId)}/surveys/${encodeURIComponent(surveyId)}/extraction/reviews`,
      { extractionId, expectedVersion, decisions, note },
      surveyReviewSchema,
      { contractId: CUSTOMER_CONTRACTS.surveyReviewCreate.id },
    );
  }

  listSurveyFieldReviews(projectId: string, surveyId: string) {
    return this.api.get(
      `api/v1/projects/${encodeURIComponent(projectId)}/surveys/${encodeURIComponent(surveyId)}/field-reviews`,
      surveyFieldReviewListSchema,
      { contractId: CUSTOMER_CONTRACTS.surveyFieldReviewList.id },
    );
  }

  reviewSurveyFields(
    projectId: string,
    surveyId: string,
    review: {
      readonly extractionId: string;
      readonly expectedVersion: number;
      readonly decisions: readonly SurveyFieldDecision[];
      readonly locationAcknowledgement?: { outcome: string; explanation: string } | null;
      readonly note?: string | null;
    },
  ) {
    return this.api.post(
      `api/v1/projects/${encodeURIComponent(projectId)}/surveys/${encodeURIComponent(surveyId)}/field-reviews`,
      review,
      surveyFieldReviewCreatedSchema,
      { contractId: CUSTOMER_CONTRACTS.surveyFieldReviewCreate.id },
    );
  }

  /** The pin the customer saved for this project, with or without a boundary. */
  getProjectLocation(projectId: string) {
    return this.api.get(
      `api/v1/projects/${encodeURIComponent(projectId)}/location`,
      projectLocationSchema,
      { contractId: CUSTOMER_CONTRACTS.projectLocationGet.id },
    );
  }

  saveProjectLocation(
    projectId: string,
    pin: {
      readonly expectedVersion: number;
      readonly latitude: number;
      readonly longitude: number;
      readonly localityName: string;
    },
  ) {
    return this.api.put(
      `api/v1/projects/${encodeURIComponent(projectId)}/location`,
      pin,
      projectLocationSchema,
      { contractId: CUSTOMER_CONTRACTS.projectLocationSave.id },
    );
  }

  getLand(projectId: string): Observable<LandGeometry | null> {
    return this.api.get(
      `api/v1/projects/${encodeURIComponent(projectId)}/land`,
      landResponseSchema,
      { contractId: CUSTOMER_CONTRACTS.landGet.id },
    );
  }

  replaceLand(
    projectId: string,
    exterior: readonly { x: number; y: number }[],
    expectedCurrentLandRevisionId: string | null,
    extras: LandReplaceExtras = {},
  ): Observable<LandGeometry> {
    return this.api.put(
      `api/v1/projects/${encodeURIComponent(projectId)}/land`,
      {
        exterior,
        expectedCurrentLandRevisionId,
        ...extras,
      },
      landSchema,
      { contractId: CUSTOMER_CONTRACTS.landReplace.id },
    );
  }

  /**
   * Server-side preview of a map-drawn boundary: WGS84 longitude/latitude points are projected by the
   * backend (PROJ; EPSG:5235 inside Sri Lanka) into the local metric frame. Nothing is saved.
   */
  previewLandTransform(
    projectId: string,
    lngLat: readonly { lng: number; lat: number }[],
  ): Observable<LandTransformPreview> {
    return this.api.post(
      `api/v1/projects/${encodeURIComponent(projectId)}/land/transform-preview`,
      georeferenceOf(lngLat),
      transformPreviewSchema,
      { contractId: CUSTOMER_CONTRACTS.landTransformPreview.id },
    );
  }

  /**
   * Saves a map-drawn boundary as a new land revision. The backend computes the local metric
   * exterior from the georeference, so no `exterior` is sent (sending both is rejected).
   */
  replaceLandFromMap(
    projectId: string,
    lngLat: readonly { lng: number; lat: number }[],
    expectedCurrentLandRevisionId: string | null,
    extras: LandReplaceExtras = {},
  ): Observable<LandGeometry> {
    return this.api.put(
      `api/v1/projects/${encodeURIComponent(projectId)}/land`,
      { expectedCurrentLandRevisionId, georeference: georeferenceOf(lngLat), ...extras },
      landSchema,
      { contractId: CUSTOMER_CONTRACTS.landReplace.id },
    );
  }

  getLandOrientation(projectId: string): Observable<LandOrientation> {
    return this.api.get(
      `api/v1/projects/${encodeURIComponent(projectId)}/land/orientation`,
      landOrientationSchema,
      { contractId: CUSTOMER_CONTRACTS.landOrientation.id },
    );
  }

  /** A null bearing withdraws the confirmation, so north reads "not established" again. */
  setLandOrientation(
    projectId: string,
    expectedLandRevisionId: string,
    northBearingDeg: number | null,
    source: NorthSource,
  ): Observable<LandOrientation> {
    return this.api.put(
      `api/v1/projects/${encodeURIComponent(projectId)}/land/orientation`,
      { expectedLandRevisionId, northBearingDeg, source },
      landOrientationSchema,
      { contractId: CUSTOMER_CONTRACTS.landOrientationSet.id },
    );
  }

  /** The sides on which the survey evidence shows a gate. Evidence for access planning, never legal access. */
  setLandGates(
    projectId: string,
    expectedLandRevisionId: string,
    edgeIds: readonly string[],
  ): Observable<LandGates> {
    return this.api.put(
      `api/v1/projects/${encodeURIComponent(projectId)}/land/gates`,
      { expectedLandRevisionId, edgeIds },
      landGatesSchema,
      { contractId: CUSTOMER_CONTRACTS.landGatesSet.id },
    );
  }

  getLandEdges(projectId: string): Observable<readonly LandEdge[]> {
    return this.api
      .get(`api/v1/projects/${encodeURIComponent(projectId)}/land/edges`, landEdgesSchema, {
        contractId: CUSTOMER_CONTRACTS.landEdges.id,
      })
      .pipe(map((result) => result.edges ?? []));
  }

  setLandEdgeRole(
    projectId: string,
    edgeId: string,
    expectedLandRevisionId: string,
    role: LandEdgeRole,
    evidenceNote?: string,
  ): Observable<readonly LandEdge[]> {
    return this.api
      .put(
        `api/v1/projects/${encodeURIComponent(projectId)}/land/edges/${encodeURIComponent(edgeId)}/role`,
        {
          expectedLandRevisionId,
          role,
          ...(evidenceNote ? { evidenceNote } : {}),
        },
        landEdgesSchema,
        { contractId: CUSTOMER_CONTRACTS.landEdgeRole.id },
      )
      .pipe(map((result) => result.edges ?? []));
  }

  validateLand(projectId: string, exterior: readonly { x: number; y: number }[]) {
    return this.api.post(
      `api/v1/projects/${encodeURIComponent(projectId)}/land/validate`,
      { exterior },
      landValidationSchema,
      { contractId: CUSTOMER_CONTRACTS.landValidate.id },
    );
  }

  confirmLand(projectId: string, land: LandGeometry): Observable<LandGeometry> {
    return this.api.post(
      `api/v1/projects/${encodeURIComponent(projectId)}/land/confirm`,
      {
        expectedCurrentLandRevisionId: land.landRevisionId,
        exterior: land.exterior,
        surveyId: land.surveyId ?? undefined,
        // Carry the customer's pin and the reported area into the confirmed revision.
        location: locationInputOf(land),
        reportedArea: land.reportedArea
          ? {
              originalValue: land.reportedArea.originalValue,
              unit: land.reportedArea.unit,
              sourceFileId: land.reportedArea.sourceFileId,
              sourcePageNumber: land.reportedArea.sourcePageNumber,
              sourceReferenceText: land.reportedArea.sourceReferenceText,
              reviewStatus: land.reportedArea.reviewStatus,
            }
          : undefined,
      },
      landSchema,
      { contractId: CUSTOMER_CONTRACTS.landConfirm.id },
    );
  }

  getRequirements(projectId: string): Observable<RequirementsSnapshot | null> {
    return this.api.get(
      `api/v1/projects/${encodeURIComponent(projectId)}/requirements`,
      requirementsResponseSchema,
      { contractId: CUSTOMER_CONTRACTS.requirementsGet.id },
    );
  }

  getRequirementsCatalogue(projectId: string): Observable<RequirementsCatalogue> {
    return this.api.get(
      `api/v1/projects/${encodeURIComponent(projectId)}/requirements/catalogue`,
      requirementsCatalogueSchema,
      { contractId: CUSTOMER_CONTRACTS.requirementsCatalogue.id },
    );
  }

  saveRequirements(
    projectId: string,
    input: SaveRequirementsInput,
  ): Observable<RequirementsSnapshot> {
    return this.api.put(
      `api/v1/projects/${encodeURIComponent(projectId)}/requirements`,
      input,
      requirementsSchema,
      { contractId: CUSTOMER_CONTRACTS.requirementsSave.id },
    );
  }

  startGeneration(
    projectId: string,
    landRevisionId: string,
    requirementsRevisionId: string,
    seed: number,
    idempotencyKey: string,
  ): Observable<GenerationJob> {
    return this.api.post(
      `api/v1/projects/${encodeURIComponent(projectId)}/generation-jobs`,
      {
        expectedLandRevisionId: landRevisionId,
        expectedRequirementsRevisionId: requirementsRevisionId,
        idempotencyKey,
        seed,
      },
      generationJobSchema,
      { contractId: CUSTOMER_CONTRACTS.generationCreate.id, idempotencyKey, timeoutMs: 60_000 },
    );
  }

  /** Earlier runs of this project, newest first, so a saved run can be shown again without regenerating. */
  listGenerationJobs(projectId: string): Observable<readonly GenerationJobSummary[]> {
    return this.api
      .get(
        `api/v1/projects/${encodeURIComponent(projectId)}/generation-jobs`,
        generationJobListSchema,
        { contractId: CUSTOMER_CONTRACTS.generationList.id },
      )
      .pipe(map((r) => r.items));
  }

  getGeneration(projectId: string, jobId: string): Observable<GenerationJob> {
    return this.api.get(
      `api/v1/projects/${encodeURIComponent(projectId)}/generation-jobs/${encodeURIComponent(jobId)}`,
      generationJobSchema,
      { contractId: CUSTOMER_CONTRACTS.generationGet.id },
    );
  }

  listSubscriptionPlans(): Observable<readonly SubscriptionPlan[]> {
    return this.api
      .get('api/v1/subscriptions/plans', subscriptionPlansSchema, {
        contractId: CUSTOMER_CONTRACTS.subscriptionPlans.id,
      })
      .pipe(map((r) => r.plans));
  }

  getEntitlement(): Observable<Entitlement> {
    return this.api.get('api/v1/users/me/entitlement', entitlementSchema, {
      contractId: CUSTOMER_CONTRACTS.entitlementGet.id,
    });
  }

  checkout(planCode: string, paymentReference: string): Observable<Entitlement> {
    return this.api.post(
      'api/v1/subscriptions/checkout',
      { planCode, paymentReference },
      entitlementSchema,
      { contractId: CUSTOMER_CONTRACTS.checkout.id },
    );
  }

  assessFeasibility(
    projectId: string,
    expected: { readonly landRevisionId: string; readonly requirementsRevisionId: string } | null,
  ): Observable<Feasibility> {
    const body = expected
      ? {
          expectedLandRevisionId: expected.landRevisionId,
          expectedRequirementsRevisionId: expected.requirementsRevisionId,
        }
      : {};
    return this.api.post(
      `api/v1/projects/${encodeURIComponent(projectId)}/feasibility`,
      body,
      feasibilitySchema,
      { contractId: CUSTOMER_CONTRACTS.feasibilityAssess.id },
    );
  }

  /** Read-only what-if of an unsaved selection on the confirmed land. Nothing is saved and no revision is created. */
  previewFeasibility(
    projectId: string,
    selection: {
      readonly floorCount: number;
      readonly catalogueVersion: string;
      readonly rooms: readonly { readonly roomType: string; readonly count: number }[];
      readonly additionalSpaces: readonly string[];
    },
  ): Observable<Feasibility> {
    return this.api.post(
      `api/v1/projects/${encodeURIComponent(projectId)}/feasibility/preview`,
      selection,
      feasibilitySchema,
      { contractId: CUSTOMER_CONTRACTS.feasibilityPreview.id },
    );
  }

  layoutCheck(projectId: string, selection: LayoutSelection): Observable<LayoutCheckAnswer> {
    return this.api.post(
      `api/v1/projects/${encodeURIComponent(projectId)}/feasibility/layout-check`,
      selection,
      layoutCheckSchema,
      { contractId: CUSTOMER_CONTRACTS.feasibilityLayoutCheck.id },
    );
  }

  /** Which rooms may still be added to an unsaved selection, what is left of the buildable area, and fitting alternatives. */
  capacity(
    projectId: string,
    selection: Parameters<CustomerApi['previewFeasibility']>[1],
  ): Observable<Capacity> {
    return this.api.post(
      `api/v1/projects/${encodeURIComponent(projectId)}/feasibility/capacity`,
      selection,
      capacitySchema,
      { contractId: CUSTOMER_CONTRACTS.feasibilityCapacity.id },
    );
  }

  archiveProject(projectId: string, revision: number): Observable<ProjectSummary> {
    return this.api.post(
      `api/v1/projects/${encodeURIComponent(projectId)}/archive`,
      { revision },
      projectSchema,
      { contractId: CUSTOMER_CONTRACTS.projectArchive.id },
    );
  }

  restoreProject(projectId: string, revision: number): Observable<ProjectSummary> {
    return this.api.post(
      `api/v1/projects/${encodeURIComponent(projectId)}/restore`,
      { revision },
      projectSchema,
      { contractId: CUSTOMER_CONTRACTS.projectRestore.id },
    );
  }

  transferProject(
    projectId: string,
    newOwnerId: string,
    revision: number,
  ): Observable<ProjectSummary> {
    return this.api.post(
      `api/v1/projects/${encodeURIComponent(projectId)}/transfer-ownership`,
      { newOwnerId, revision },
      projectSchema,
      { contractId: CUSTOMER_CONTRACTS.projectTransfer.id },
    );
  }

  saveDesignMethod(
    projectId: string,
    input: {
      readonly expectedRevisionId: string;
      readonly catalogueVersion: string;
      readonly designMethod: string | null;
    },
  ): Observable<RequirementsSnapshot> {
    return this.api.put(
      `api/v1/projects/${encodeURIComponent(projectId)}/design-method`,
      input,
      requirementsSchema,
      { contractId: CUSTOMER_CONTRACTS.designMethodSave.id },
    );
  }

  compareAlternatives(projectId: string, jobId: string): Observable<AlternativeComparison> {
    return this.api.get(
      `api/v1/projects/${encodeURIComponent(projectId)}/generation-jobs/${encodeURIComponent(jobId)}/compare`,
      comparisonSchema,
      { contractId: CUSTOMER_CONTRACTS.generationCompare.id },
    );
  }

  createManualPlan(
    projectId: string,
    geometry: PlanGeometry,
    changeSummary: string | null,
  ): Observable<SelectedPlan> {
    return this.api.post(
      `api/v1/projects/${encodeURIComponent(projectId)}/plans/manual`,
      { geometry, changeSummary },
      selectedPlanSchema,
      { contractId: CUSTOMER_CONTRACTS.planCreateManual.id },
    );
  }

  selectLayout(projectId: string, jobId: string, candidateId: string) {
    return this.api.post(
      `api/v1/projects/${encodeURIComponent(projectId)}/generation-jobs/${encodeURIComponent(jobId)}/select`,
      { alternativeId: candidateId },
      selectedPlanSchema,
      { contractId: CUSTOMER_CONTRACTS.generationSelect.id },
    );
  }

  listProjectPlans(projectId: string) {
    return this.api.get(
      `api/v1/projects/${encodeURIComponent(projectId)}/plans`,
      z.object({
        plans: z.array(
          z.object({
            planId: z.string(),
            headRevisionId: z.nullable(z.string()),
            headVersionNumber: z.nullable(z.number()),
            headCreatedAtUtc: z.nullable(z.string()),
            confirmation: z.nullable(z.object(confirmationSummaryFields)),
          }),
        ),
      }),
      { contractId: CUSTOMER_CONTRACTS.planList.id },
    );
  }

  getGenerationCurrency(projectId: string, jobId: string) {
    return this.api.get(
      `api/v1/projects/${encodeURIComponent(projectId)}/generation-jobs/${encodeURIComponent(jobId)}/currency`,
      currencySchema,
      { contractId: CUSTOMER_CONTRACTS.generationCurrency.id },
    );
  }

  getPlanCurrency(projectId: string, planId: string) {
    return this.api.get(
      `api/v1/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(planId)}/currency`,
      currencySchema,
      { contractId: CUSTOMER_CONTRACTS.planCurrency.id },
    );
  }

  getPlan(projectId: string, planId: string): Observable<ProjectPlan> {
    return this.api.get(
      `api/v1/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(planId)}`,
      planSchema,
      { contractId: CUSTOMER_CONTRACTS.planGet.id },
    );
  }

  applyEditCandidate(
    projectId: string,
    planId: string,
    candidateId: string,
    acknowledgedWarnings: boolean,
  ) {
    return this.api.post(
      `api/v1/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(planId)}/candidates/${encodeURIComponent(candidateId)}/apply`,
      { acknowledgedWarnings },
      candidateResultSchema,
      { contractId: CUSTOMER_CONTRACTS.editCandidateApply.id },
    );
  }
  rejectEditCandidate(projectId: string, planId: string, candidateId: string) {
    return this.api.post(
      `api/v1/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(planId)}/candidates/${encodeURIComponent(candidateId)}/reject`,
      null,
      candidateResultSchema,
      { contractId: CUSTOMER_CONTRACTS.editCandidateReject.id },
    );
  }
  listPlanVersions(projectId: string, planId: string): Observable<readonly PlanRevision[]> {
    return this.api
      .get(
        `api/v1/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(planId)}/versions`,
        revisionListSchema,
        { contractId: CUSTOMER_CONTRACTS.planVersions.id, params: { pageSize: 50 } },
      )
      .pipe(map((x) => x.revisions));
  }
  confirmPlan(projectId: string, plan: ProjectPlan, acknowledgedWarnings: boolean) {
    return this.api.post(
      `api/v1/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(plan.planId)}/confirm`,
      {
        revisionId: plan.revisionId,
        expectedGeometryHash: plan.geometryHash,
        acknowledgedWarnings,
      },
      confirmationSchema,
      { contractId: CUSTOMER_CONTRACTS.planConfirm.id },
    );
  }
  revertPlan(
    projectId: string,
    planId: string,
    currentRevisionId: string,
    targetRevisionId: string,
  ) {
    return this.api.post(
      `api/v1/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(planId)}/revert`,
      { expectedBaseRevisionId: currentRevisionId, targetRevisionId },
      selectedPlanSchema,
      { contractId: CUSTOMER_CONTRACTS.planRevert.id },
    );
  }
  listReports(projectId: string): Observable<readonly ProjectReport[]> {
    return this.api
      .get(`api/v1/projects/${encodeURIComponent(projectId)}/reports`, reportsSchema, {
        contractId: CUSTOMER_CONTRACTS.reportsList.id,
      })
      .pipe(map((x) => x.reports));
  }
  createReport(projectId: string, plan: ProjectPlan, confirmationId: string) {
    const reportId = crypto.randomUUID();
    return this.api.post(
      `api/v1/projects/${encodeURIComponent(projectId)}/reports`,
      {
        confirmationId,
        geometryHash: plan.geometryHash,
        planId: plan.planId,
        planRevisionId: plan.revisionId,
        reportId,
      },
      reportCreateSchema,
      { contractId: CUSTOMER_CONTRACTS.reportsCreate.id, idempotencyKey: reportId },
    );
  }
  downloadReport(projectId: string, reportId: string) {
    return this.api.getBlob(
      `api/v1/projects/${encodeURIComponent(projectId)}/reports/${encodeURIComponent(reportId)}/download`,
      { contractId: CUSTOMER_CONTRACTS.reportDownload.id },
    );
  }
  listArchitects(): Observable<readonly ArchitectDirectoryEntry[]> {
    return this.api
      .get('api/v1/architects', architectsSchema, {
        contractId: CUSTOMER_CONTRACTS.architectsList.id,
      })
      .pipe(map((x) => x.architects));
  }
  listArchitectRequests(projectId: string): Observable<readonly ArchitectRequest[]> {
    return this.api
      .get(
        `api/v1/projects/${encodeURIComponent(projectId)}/architect-requests`,
        architectRequestsSchema,
        { contractId: CUSTOMER_CONTRACTS.architectRequestsList.id },
      )
      .pipe(map((x) => x.requests));
  }
  voiceStatus(): Observable<VoiceStatusView> {
    return this.api.get('api/v1/assistant/voice/status', voiceStatusSchema, {
      contractId: CUSTOMER_CONTRACTS.voiceStatus.id,
      skipGlobalLoading: true,
    });
  }
  transcribe(projectId: string, audio: Blob, language: string) {
    const body = new FormData();
    body.append('audio', audio, 'recording');
    body.append('language', language);
    return this.api.post(`${assistantRoot(projectId)}/transcribe`, body, transcriptSchema, {
      contractId: projectId
        ? CUSTOMER_CONTRACTS.voiceTranscribe.id
        : CUSTOMER_CONTRACTS.accountTranscribe.id,
      timeoutMs: 60_000,
      skipGlobalLoading: true,
    });
  }
  speech(projectId: string, text: string, voice: string, language: string): Observable<Blob> {
    return this.api.postForBlob(
      `${assistantRoot(projectId)}/speech`,
      { text, voice, language },
      {
        contractId: projectId
          ? CUSTOMER_CONTRACTS.voiceSpeech.id
          : CUSTOMER_CONTRACTS.accountSpeech.id,
        timeoutMs: 60_000,
        skipGlobalLoading: true,
      },
    );
  }
  /** A read-only question from any page; the server loads the project facts it may use. */
  askAssistant(question: PageQuestion): Observable<PageAnswer> {
    return this.api.post('api/v1/assistant/ask', question, pageAnswerSchema, {
      contractId: CUSTOMER_CONTRACTS.pageAsk.id,
      timeoutMs: 60_000,
      skipGlobalLoading: true,
    });
  }
  assistantStatus(): Observable<AssistantStatus> {
    return this.api.get('api/v1/assistant/status', assistantStatusSchema, {
      contractId: CUSTOMER_CONTRACTS.assistantStatus.id,
    });
  }
  assistantTurn(
    projectId: string,
    planId: string,
    request: AssistantTurnRequest,
  ): Observable<AssistantTurn> {
    return this.api.post(
      `api/v1/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(planId)}/assistant/turn`,
      request,
      assistantTurnSchema,
      { contractId: CUSTOMER_CONTRACTS.assistantTurn.id, timeoutMs: 60_000 },
    );
  }
  proposeAiEdit(
    projectId: string,
    planId: string,
    expectedBaseRevisionId: string,
    instruction: string,
  ): Observable<AiEditProposal> {
    return this.api.post(
      `api/v1/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(planId)}/ai-edit/proposals`,
      { expectedBaseRevisionId, instruction },
      aiEditProposalSchema,
      { contractId: CUSTOMER_CONTRACTS.aiEditProposal.id, timeoutMs: 60_000 },
    );
  }
}
