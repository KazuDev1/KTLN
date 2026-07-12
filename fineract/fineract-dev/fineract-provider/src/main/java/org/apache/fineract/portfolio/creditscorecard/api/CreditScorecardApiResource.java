/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership. The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License. You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied. See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */
package org.apache.fineract.portfolio.creditscorecard.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.ArraySchema;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.parameters.RequestBody;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.PUT;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.UriInfo;
import java.math.BigDecimal;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import org.apache.fineract.commands.domain.CommandWrapper;
import org.apache.fineract.commands.service.CommandWrapperBuilder;
import org.apache.fineract.commands.service.PortfolioCommandSourceWritePlatformService;
import org.apache.fineract.infrastructure.core.api.ApiRequestParameterHelper;
import org.apache.fineract.infrastructure.core.data.CommandProcessingResult;
import org.apache.fineract.infrastructure.core.exception.PlatformServiceUnavailableException;
import org.apache.fineract.infrastructure.core.serialization.ApiRequestJsonSerializationSettings;
import org.apache.fineract.infrastructure.core.serialization.DefaultToApiJsonSerializer;
import org.apache.fineract.infrastructure.core.serialization.FromJsonHelper;
import org.apache.fineract.infrastructure.core.service.Page;
import org.apache.fineract.infrastructure.core.service.SearchParameters;
import org.apache.fineract.infrastructure.security.service.PlatformSecurityContext;
import org.apache.fineract.infrastructure.security.service.SqlValidator;
import org.apache.fineract.portfolio.creditscorecard.data.CreditScorecardFeatureData;
import org.apache.fineract.portfolio.creditscorecard.domain.MLScorecardFields;
import org.apache.fineract.portfolio.creditscorecard.provider.ScorecardServiceProvider;
import org.apache.fineract.portfolio.creditscorecard.service.CreditScorecardHttpClient;
import org.apache.fineract.portfolio.creditscorecard.service.CreditScorecardReadPlatformService;
import org.apache.fineract.portfolio.creditscorecard.service.CreditScorecardWritePlatformService;
import org.apache.fineract.portfolio.creditscorecard.config.CreditScorecardClientConfig;
import org.apache.fineract.portfolio.creditscorecard.data.CreditScoreRequest;
import org.apache.fineract.portfolio.creditscorecard.data.CreditScoreResponse;
import org.apache.fineract.portfolio.creditscorecard.domain.CreditScorecard;
import org.apache.fineract.portfolio.creditscorecard.domain.CreditScorecardRepository;
import org.apache.fineract.portfolio.creditscorecard.exception.CreditScorecardNotFoundException;
import org.apache.fineract.portfolio.loanaccount.domain.Loan;
import org.apache.fineract.portfolio.loanproduct.productmix.domain.LoanProductScorecardFeatureRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Scope;
import org.springframework.stereotype.Component;

@Path("/v1/creditScorecard")
@Component
@Scope("singleton")
@Tag(name = "CreditScorecard", description = "")
public class CreditScorecardApiResource {

        private final Set<String> featuresDataParameters = new HashSet<>(
                        Arrays.asList("id", "name", "valueType", "dataType", "category", "valueTypeOptions",
                                        "dataTypeOptions", "categoryOptions"));

        private final String resourceNameForPermissions = "CREDIT_SCORECARD";

        private final PlatformSecurityContext context;
        private final ScorecardServiceProvider scorecardServiceProvider;
        private final DefaultToApiJsonSerializer<CreditScorecardFeatureData> toApiJsonSerializer;
        private final DefaultToApiJsonSerializer<CreditScorecard> creditScorecardSerializer;
        private final ApiRequestParameterHelper apiRequestParameterHelper;
        private final PortfolioCommandSourceWritePlatformService commandsSourceWritePlatformService;
        private final CreditScorecardHttpClient creditScorecardHttpClient;
        private final FromJsonHelper fromJsonHelper;
        private final CreditScorecardRepository creditScorecardRepository;
        private final SqlValidator sqlValidator;
        private final CreditScorecardWritePlatformService creditScorecardWritePlatformService;
        private final CreditScorecardClientConfig creditScorecardClientConfig;
        private final LoanProductScorecardFeatureRepository loanProductScorecardFeatureRepository;
        private static final Logger log = LoggerFactory.getLogger(CreditScorecardApiResource.class);

        @Autowired
        public CreditScorecardApiResource(final PlatformSecurityContext context,
                        final ScorecardServiceProvider scorecardServiceProvider,
                        final DefaultToApiJsonSerializer<CreditScorecardFeatureData> toApiJsonSerializer,
                        final DefaultToApiJsonSerializer<CreditScorecard> creditScorecardSerializer,
                        final ApiRequestParameterHelper apiRequestParameterHelper,
                        final PortfolioCommandSourceWritePlatformService commandsSourceWritePlatformService,
                        final CreditScorecardHttpClient creditScorecardHttpClient,
                        final FromJsonHelper fromJsonHelper,
                        final CreditScorecardRepository creditScorecardRepository,
                        final SqlValidator sqlValidator,
                        final CreditScorecardWritePlatformService creditScorecardWritePlatformService,
                        final CreditScorecardClientConfig creditScorecardClientConfig,
                        final LoanProductScorecardFeatureRepository loanProductScorecardFeatureRepository) {
                this.context = context;
                this.scorecardServiceProvider = scorecardServiceProvider;
                this.toApiJsonSerializer = toApiJsonSerializer;
                this.creditScorecardSerializer = creditScorecardSerializer;
                this.apiRequestParameterHelper = apiRequestParameterHelper;
                this.commandsSourceWritePlatformService = commandsSourceWritePlatformService;
                this.creditScorecardHttpClient = creditScorecardHttpClient;
                this.fromJsonHelper = fromJsonHelper;
                this.creditScorecardRepository = creditScorecardRepository;
                this.sqlValidator = sqlValidator;
                this.creditScorecardWritePlatformService = creditScorecardWritePlatformService;
                this.creditScorecardClientConfig = creditScorecardClientConfig;
                this.loanProductScorecardFeatureRepository = loanProductScorecardFeatureRepository;
        }

        @GET
        @Path("features")
        @Consumes({ MediaType.APPLICATION_JSON })
        @Produces({ MediaType.APPLICATION_JSON })
        @Operation(summary = "Retrieve Scorecard Features", description = "Returns the list of defined scorecard features.")
        @ApiResponses({
                        @ApiResponse(responseCode = "200", description = "OK", content = @Content(array = @ArraySchema(schema = @Schema(implementation = CreditScorecardApiResourceSwagger.GetScorecardFeatureResponse.class))))
        })
        public String retrieveAllScoringFeatures(@QueryParam("offset") @Parameter(description = "offset") final Integer offset,
                        @QueryParam("limit") @Parameter(description = "limit") final Integer limit,
                        @QueryParam("orderBy") @Parameter(description = "orderBy") final String orderBy,
                        @QueryParam("sortOrder") @Parameter(description = "sortOrder") final String sortOrder,
                        @Context final UriInfo uriInfo) {
                this.context.authenticatedUser().validateHasReadPermission(this.resourceNameForPermissions);
                if (orderBy != null) {
                        this.sqlValidator.validate(orderBy);
                }
                if (sortOrder != null) {
                        this.sqlValidator.validate(sortOrder);
                }
                final String serviceName = "CreditScorecardReadPlatformService";
                final CreditScorecardReadPlatformService scorecardService = (CreditScorecardReadPlatformService) scorecardServiceProvider
                                .getScorecardService(serviceName);
                if (scorecardService == null) {
                        throw new PlatformServiceUnavailableException(
                                        "err.msg.credit.scorecard.service.implementation.missing",
                                        ScorecardServiceProvider.SERVICE_MISSING + serviceName, serviceName);
                }
                final SearchParameters searchParameters = SearchParameters.builder().limit(limit).offset(offset)
                                .orderBy(orderBy).sortOrder(sortOrder).build();
                final Page<CreditScorecardFeatureData> scoringFeaturesPage = scorecardService
                                .findAllFeaturesWithNotFoundDetection(searchParameters);
                final ApiRequestJsonSerializationSettings settings = this.apiRequestParameterHelper
                                .process(uriInfo.getQueryParameters());
                return this.toApiJsonSerializer.serialize(settings, scoringFeaturesPage, this.featuresDataParameters);
        }

        @GET
        @Path("features/{featureId}")
        @Consumes({ MediaType.APPLICATION_JSON })
        @Produces({ MediaType.APPLICATION_JSON })
        @Operation(summary = "Retrieve a Scorecard Feature", description = "Returns the details of a defined Scorecard Feature.\n\nExample Requests:\n\nscorecard/features/1")
        @ApiResponses({
                        @ApiResponse(responseCode = "200", description = "OK", content = @Content(schema = @Schema(implementation = CreditScorecardApiResourceSwagger.GetScorecardFeatureResponse.class))) })
        public String retrieveScoringFeature(
                        @PathParam("featureId") @Parameter(description = "featureId") final Long featureId,
                        @Context final UriInfo uriInfo) {
                this.context.authenticatedUser().validateHasReadPermission(this.resourceNameForPermissions);
                final ApiRequestJsonSerializationSettings settings = this.apiRequestParameterHelper
                                .process(uriInfo.getQueryParameters());

                // Only fetch feature data when template mode is enabled to maintain backward compatibility
                // Non-template requests should not fetch feature data (original behavior)
                // Service instantiation and null-check only happen when template mode is enabled
                CreditScorecardFeatureData scorecardFeature = null;
                if (settings.isTemplate()) {
                        final String serviceName = "CreditScorecardReadPlatformService";
                        final CreditScorecardReadPlatformService scorecardService = (CreditScorecardReadPlatformService) scorecardServiceProvider
                                        .getScorecardService(serviceName);
                        if (scorecardService == null) {
                                throw new PlatformServiceUnavailableException(
                                                "err.msg.credit.scorecard.service.implementation.missing",
                                                ScorecardServiceProvider.SERVICE_MISSING + serviceName, serviceName);
                        }
                        
                        scorecardFeature = scorecardService.findOneFeatureWithNotFoundDetection(featureId).toData();
                        final CreditScorecardFeatureData templateData = scorecardService.retrieveNewScorecardFeatureDetails();
                        scorecardFeature = CreditScorecardFeatureData.withTemplate(scorecardFeature, templateData);
                }

                return this.toApiJsonSerializer.serialize(settings, scorecardFeature, this.featuresDataParameters);
        }

        @GET
        @Path("features/template")
        @Consumes({ MediaType.APPLICATION_JSON })
        @Produces({ MediaType.APPLICATION_JSON })
        @Operation(summary = "Retrieve Scorecard Feature Template", description = "This is a convenience resource. It can be useful when building maintenance user interface screens for client applications. The template data returned consists of any or all of:\n\nField Defaults\nAllowed description Lists\nExample Request:\n\nscorecard/features/template")
        @ApiResponses({
                        @ApiResponse(responseCode = "200", description = "OK", content = @Content(schema = @Schema(implementation = CreditScorecardApiResourceSwagger.GetScorecardFeaturesTemplateResponse.class))) })
        public String retrieveNewScorecardFeatureDetails(@Context final UriInfo uriInfo) {
                this.context.authenticatedUser().validateHasReadPermission(this.resourceNameForPermissions);
                final String serviceName = "CreditScorecardReadPlatformService";
                final CreditScorecardReadPlatformService scorecardService = (CreditScorecardReadPlatformService) scorecardServiceProvider
                                .getScorecardService(serviceName);
                if (scorecardService == null) {
                        throw new PlatformServiceUnavailableException(
                                        "err.msg.credit.scorecard.service.implementation.missing",
                                        ScorecardServiceProvider.SERVICE_MISSING + serviceName, serviceName);
                }
                final CreditScorecardFeatureData scorecardFeature = scorecardService
                                .retrieveNewScorecardFeatureDetails();
                final ApiRequestJsonSerializationSettings settings = this.apiRequestParameterHelper
                                .process(uriInfo.getQueryParameters());
                return this.toApiJsonSerializer.serialize(settings, scorecardFeature, this.featuresDataParameters);
        }

        @POST
        @Path("features")
        @Consumes({ MediaType.APPLICATION_JSON })
        @Produces({ MediaType.APPLICATION_JSON })
        @Operation(summary = "Create/Define a Scorecard Feature", description = "Define a new scorecard feature that can later be associated with loans and savings through their respective product definitions or directly on each account instance.")
        @RequestBody(required = true, content = @Content(schema = @Schema(implementation = CreditScorecardApiResourceSwagger.PostScorecardFeatureRequest.class)))
        @ApiResponses({
                        @ApiResponse(responseCode = "200", description = "OK", content = @Content(schema = @Schema(implementation = CreditScorecardApiResourceSwagger.PostScorecardFeatureResponse.class))) })
        public String createScoringFeature(@Parameter(hidden = true) final String apiRequestBodyAsJson) {
                final CommandWrapper commandRequest = new CommandWrapperBuilder().createCreditScorecardFeature()
                                .withJson(apiRequestBodyAsJson)
                                .build();
                final CommandProcessingResult result = this.commandsSourceWritePlatformService
                                .logCommandSource(commandRequest);
                return this.toApiJsonSerializer.serialize(result);
        }

        @PUT
        @Path("features/{featureId}")
        @Consumes({ MediaType.APPLICATION_JSON })
        @Produces({ MediaType.APPLICATION_JSON })
        @Operation(summary = "Update a Scorecard Feature", description = "Updates the details of a Scorecard Feature.")
        @RequestBody(required = true, content = @Content(schema = @Schema(implementation = CreditScorecardApiResourceSwagger.PutScorecardFeaturesFeatureIdRequest.class)))
        @ApiResponses({
                        @ApiResponse(responseCode = "200", description = "OK", content = @Content(schema = @Schema(implementation = CreditScorecardApiResourceSwagger.PutScorecardFeaturesFeatureIdResponse.class))) })
        public String updateScoringFeature(
                        @PathParam("featureId") @Parameter(description = "featureId") final Long featureId,
                        @Parameter(hidden = true) final String apiRequestBodyAsJson) {
                final CommandWrapper commandRequest = new CommandWrapperBuilder()
                                .updateCreditScorecardFeature(featureId)
                                .withJson(apiRequestBodyAsJson).build();
                final CommandProcessingResult result = this.commandsSourceWritePlatformService
                                .logCommandSource(commandRequest);
                return this.toApiJsonSerializer.serialize(result);
        }

        @DELETE
        @Path("features/{featureId}")
        @Consumes({ MediaType.APPLICATION_JSON })
        @Produces({ MediaType.APPLICATION_JSON })
        @Operation(summary = "Delete a Scorecard Feature", description = "Deletes a Scorecard Feature.")
        @ApiResponses({
                        @ApiResponse(responseCode = "200", description = "OK", content = @Content(schema = @Schema(implementation = CreditScorecardApiResourceSwagger.DeleteScorecardFeaturesFeatureIdResponse.class))) })
        public String deleteScoringFeature(
                        @PathParam("featureId") @Parameter(description = "featureId") final Long featureId) {
                final CommandWrapper commandRequest = new CommandWrapperBuilder()
                                .deleteCreditScorecardFeature(featureId).build();
                final CommandProcessingResult result = this.commandsSourceWritePlatformService
                                .logCommandSource(commandRequest);
                return this.toApiJsonSerializer.serialize(result);
        }

        @POST
        @Path("predict")
        @Consumes({ MediaType.APPLICATION_JSON })
        @Produces({ MediaType.APPLICATION_JSON })
        @Operation(summary = "Predict Credit Score (Test)", description = "Directly calls the ML service for testing purposes.")
        @RequestBody(required = true, content = @Content(schema = @Schema(description = "Credit score prediction request with feature fields")))
        @ApiResponses({
                        @ApiResponse(responseCode = "200", description = "OK", content = @Content(schema = @Schema(implementation = CreditScoreResponse.class))),
                        @ApiResponse(responseCode = "400", description = "Bad Request - Invalid or missing request body"),
                        @ApiResponse(responseCode = "500", description = "Internal Server Error")
        })
        public String predictCreditScore(@Parameter(hidden = true) final String apiRequestBodyAsJson) {
                // Log incoming request for debugging
                org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(CreditScorecardApiResource.class);
                
                log.info("Received credit score prediction request. Body is null: {}, empty: {}, length: {}", 
                                apiRequestBodyAsJson == null, 
                                apiRequestBodyAsJson != null && apiRequestBodyAsJson.trim().isEmpty(),
                                apiRequestBodyAsJson != null ? apiRequestBodyAsJson.length() : 0);
                
                if (apiRequestBodyAsJson != null) {
                        log.debug("Request body content: {}", apiRequestBodyAsJson);
                }

                // Validate request body is not null or empty
                // Note: In JAX-RS, the request body stream can only be read once.
                // If apiRequestBodyAsJson is null, it means either:
                // 1. The request body was not sent
                // 2. The Content-Type header is missing or incorrect
                // 3. There's a binding issue with Jersey
                if (apiRequestBodyAsJson == null || apiRequestBodyAsJson.trim().isEmpty()) {
                        log.error("Request body is null or empty. Possible causes: missing request body, incorrect Content-Type header (should be application/json), or Jersey binding issue.");
                        throw new IllegalArgumentException(
                                        "Request body is required. Please ensure you are sending a JSON request body with Content-Type: application/json header. Required fields for Vietnam model: loan_amnt, annual_inc, dti, purpose");
                }

                final com.google.gson.JsonElement parsedCommand = fromJsonHelper.parse(apiRequestBodyAsJson);
                
                // Validate parsed command is not null
                if (parsedCommand == null || !parsedCommand.isJsonObject()) {
                        log.error("Failed to parse request body as JSON. Body: {}", apiRequestBodyAsJson);
                        throw new IllegalArgumentException(
                                        "Invalid JSON format in request body. Please provide a valid JSON object with Vietnam model feature fields: loan_amnt, annual_inc, dti, purpose");
                }

                final Locale locale = Locale.US;
                // Extract parameters (optional, with defaults from config - Vietnam model)
                final String classifier = fromJsonHelper.extractStringNamed("classifier", parsedCommand);
                final String dataset = fromJsonHelper.extractStringNamed("dataset", parsedCommand);
                final String version = fromJsonHelper.extractStringNamed("version", parsedCommand);
                
                // Extract Vietnam Credit Scoring Model fields (accept both camelCase and snake_case)
                // Required fields (4 fields)
                BigDecimal loanAmnt = fromJsonHelper.extractBigDecimalNamed("loan_amnt", parsedCommand, locale);
                if (loanAmnt == null) {
                        loanAmnt = fromJsonHelper.extractBigDecimalNamed("loanAmnt", parsedCommand, locale);
                }
                BigDecimal annualInc = fromJsonHelper.extractBigDecimalNamed("annual_inc", parsedCommand, locale);
                if (annualInc == null) {
                        annualInc = fromJsonHelper.extractBigDecimalNamed("annualInc", parsedCommand, locale);
                }
                BigDecimal dti = fromJsonHelper.extractBigDecimalNamed("dti", parsedCommand, locale);
                String purpose = fromJsonHelper.extractStringNamed("purpose", parsedCommand);
                
                // Recommended fields (5 fields)
                String term = fromJsonHelper.extractStringNamed("term", parsedCommand);
                String empLength = fromJsonHelper.extractStringNamed("emp_length", parsedCommand);
                if (empLength == null) {
                        empLength = fromJsonHelper.extractStringNamed("empLength", parsedCommand);
                }
                String homeOwnership = fromJsonHelper.extractStringNamed("home_ownership", parsedCommand);
                if (homeOwnership == null) {
                        homeOwnership = fromJsonHelper.extractStringNamed("homeOwnership", parsedCommand);
                }
                Integer delinq2yrs = fromJsonHelper.extractIntegerNamed("delinq_2yrs", parsedCommand, locale);
                if (delinq2yrs == null) {
                        delinq2yrs = fromJsonHelper.extractIntegerNamed("delinq2yrs", parsedCommand, locale);
                }
                String verificationStatus = fromJsonHelper.extractStringNamed("verification_status", parsedCommand);
                if (verificationStatus == null) {
                        verificationStatus = fromJsonHelper.extractStringNamed("verificationStatus", parsedCommand);
                }
                
                // Optional fields (15 fields)
                BigDecimal intRate = fromJsonHelper.extractBigDecimalNamed("int_rate", parsedCommand, locale);
                if (intRate == null) {
                        intRate = fromJsonHelper.extractBigDecimalNamed("intRate", parsedCommand, locale);
                }
                BigDecimal installment = fromJsonHelper.extractBigDecimalNamed("installment", parsedCommand, locale);
                Integer openAcc = fromJsonHelper.extractIntegerNamed("open_acc", parsedCommand, locale);
                if (openAcc == null) {
                        openAcc = fromJsonHelper.extractIntegerNamed("openAcc", parsedCommand, locale);
                }
                Integer pubRec = fromJsonHelper.extractIntegerNamed("pub_rec", parsedCommand, locale);
                if (pubRec == null) {
                        pubRec = fromJsonHelper.extractIntegerNamed("pubRec", parsedCommand, locale);
                }
                BigDecimal revolUtil = fromJsonHelper.extractBigDecimalNamed("revol_util", parsedCommand, locale);
                if (revolUtil == null) {
                        revolUtil = fromJsonHelper.extractBigDecimalNamed("revolUtil", parsedCommand, locale);
                }
                Integer totalAcc = fromJsonHelper.extractIntegerNamed("total_acc", parsedCommand, locale);
                if (totalAcc == null) {
                        totalAcc = fromJsonHelper.extractIntegerNamed("totalAcc", parsedCommand, locale);
                }
                Integer inqLast6mths = fromJsonHelper.extractIntegerNamed("inq_last_6mths", parsedCommand, locale);
                if (inqLast6mths == null) {
                        inqLast6mths = fromJsonHelper.extractIntegerNamed("inqLast6mths", parsedCommand, locale);
                }
                BigDecimal revolBal = fromJsonHelper.extractBigDecimalNamed("revol_bal", parsedCommand, locale);
                if (revolBal == null) {
                        revolBal = fromJsonHelper.extractBigDecimalNamed("revolBal", parsedCommand, locale);
                }
                Integer mortAcc = fromJsonHelper.extractIntegerNamed("mort_acc", parsedCommand, locale);
                if (mortAcc == null) {
                        mortAcc = fromJsonHelper.extractIntegerNamed("mortAcc", parsedCommand, locale);
                }
                Integer accOpenPast24mths = fromJsonHelper.extractIntegerNamed("acc_open_past_24mths", parsedCommand, locale);
                if (accOpenPast24mths == null) {
                        accOpenPast24mths = fromJsonHelper.extractIntegerNamed("accOpenPast24mths", parsedCommand, locale);
                }
                BigDecimal pctTlNvrDlq = fromJsonHelper.extractBigDecimalNamed("pct_tl_nvr_dlq", parsedCommand, locale);
                if (pctTlNvrDlq == null) {
                        pctTlNvrDlq = fromJsonHelper.extractBigDecimalNamed("pctTlNvrDlq", parsedCommand, locale);
                }
                Integer numAcctsEver120pd = fromJsonHelper.extractIntegerNamed("num_accts_ever_120_pd", parsedCommand, locale);
                if (numAcctsEver120pd == null) {
                        numAcctsEver120pd = fromJsonHelper.extractIntegerNamed("numAcctsEver120pd", parsedCommand, locale);
                }
                BigDecimal totCurBal = fromJsonHelper.extractBigDecimalNamed("tot_cur_bal", parsedCommand, locale);
                if (totCurBal == null) {
                        totCurBal = fromJsonHelper.extractBigDecimalNamed("totCurBal", parsedCommand, locale);
                }
                BigDecimal totalRevHiLim = fromJsonHelper.extractBigDecimalNamed("total_rev_hi_lim", parsedCommand, locale);
                if (totalRevHiLim == null) {
                        totalRevHiLim = fromJsonHelper.extractBigDecimalNamed("totalRevHiLim", parsedCommand, locale);
                }
                Integer collections12MthsExMed = fromJsonHelper.extractIntegerNamed("collections_12_mths_ex_med", parsedCommand, locale);
                if (collections12MthsExMed == null) {
                        collections12MthsExMed = fromJsonHelper.extractIntegerNamed("collections12MthsExMed", parsedCommand, locale);
                }

                // Vietnam Bank Churn V3 fields
                BigDecimal monthlyIr = fromJsonHelper.extractBigDecimalNamed("monthly_ir", parsedCommand, locale);
                if (monthlyIr == null) {
                        monthlyIr = fromJsonHelper.extractBigDecimalNamed("monthlyIr", parsedCommand, locale);
                }
                BigDecimal balance = fromJsonHelper.extractBigDecimalNamed("balance", parsedCommand, locale);

                // Legacy fields required by V3 (age, gender -> sex, occupation -> job)
                Integer age = fromJsonHelper.extractIntegerNamed("age", parsedCommand, locale);
                
                String sex = fromJsonHelper.extractStringNamed("sex", parsedCommand);
                if (sex == null) {
                        sex = fromJsonHelper.extractStringNamed("gender", parsedCommand);
                }
                
                String job = fromJsonHelper.extractStringNamed("job", parsedCommand);
                if (job == null) {
                        job = fromJsonHelper.extractStringNamed("occupation", parsedCommand);
                }


                // Log extracted values for debugging
                // Log extracted values for debugging
                log.debug("Extracted Vietnam model fields - loan_amnt: {}, annual_inc: {}, dti: {}, purpose: {}, term: {}, emp_length: {}, home_ownership: {}, delinq_2yrs: {}, verification_status: {}, monthly_ir: {}, balance: {}, age: {}, sex: {}, job: {}",
                                loanAmnt, annualInc, dti, purpose, term, empLength, homeOwnership, delinq2yrs, verificationStatus, monthlyIr, balance, age, sex, job);


                // Validate that required fields are provided
                if (loanAmnt == null || annualInc == null || dti == null || purpose == null) {
                        log.error("Missing required Vietnam model fields. Request body: {}", apiRequestBodyAsJson);
                        throw new IllegalArgumentException(
                                        "All required fields must be provided for Vietnam model. Required fields: loan_amnt, annual_inc, dti, purpose");
                }

                // Build MLScorecardFields with Vietnam model fields
                MLScorecardFields fields = new MLScorecardFields();
                fields.setLoanAmnt(loanAmnt);
                fields.setAnnualInc(annualInc);
                fields.setDti(dti);
                fields.setPurpose(purpose);
                if (term != null) {
                        fields.setTerm(term);
                }
                if (empLength != null) {
                        fields.setEmpLength(empLength);
                }
                if (homeOwnership != null) {
                        fields.setHomeOwnership(homeOwnership);
                }
                if (delinq2yrs != null) {
                        fields.setDelinq2yrs(delinq2yrs);
                }
                if (verificationStatus != null) {
                        fields.setVerificationStatus(verificationStatus);
                }
                
                // Set V3 fields
                if (monthlyIr != null) {
                        fields.setMonthlyIr(monthlyIr);
                }
                if (balance != null) {
                        fields.setBalance(balance);
                }
                if (age != null) {
                        fields.setAge(age);
                }
                if (sex != null) {
                        fields.setSex(sex);
                }
                if (job != null) {
                        fields.setJob(job);
                }

                if (intRate != null) {
                        fields.setIntRate(intRate);
                }
                if (installment != null) {
                        fields.setInstallment(installment);
                }
                
                // Extract Digital Footprint fields
                Integer batteryLevel = fromJsonHelper.extractIntegerNamed("battery_level", parsedCommand, locale);
                if (batteryLevel == null) batteryLevel = fromJsonHelper.extractIntegerNamed("batteryLevel", parsedCommand, locale);
                
                String connectionType = fromJsonHelper.extractStringNamed("connection_type", parsedCommand);
                if (connectionType == null) connectionType = fromJsonHelper.extractStringNamed("connectionType", parsedCommand);
                
                Integer submissionHour = fromJsonHelper.extractIntegerNamed("submission_hour", parsedCommand, locale);
                if (submissionHour == null) submissionHour = fromJsonHelper.extractIntegerNamed("submissionHour", parsedCommand, locale);
                
                Boolean locationMatch = fromJsonHelper.extractBooleanNamed("location_match", parsedCommand);
                if (locationMatch == null) locationMatch = fromJsonHelper.extractBooleanNamed("locationMatch", parsedCommand);
                
                Integer deviceScore = fromJsonHelper.extractIntegerNamed("device_score", parsedCommand, locale);
                if (deviceScore == null) deviceScore = fromJsonHelper.extractIntegerNamed("deviceScore", parsedCommand, locale);

                if (batteryLevel != null) fields.setBatteryLevel(batteryLevel);
                if (connectionType != null) fields.setConnectionType(connectionType);
                if (submissionHour != null) fields.setSubmissionHour(submissionHour);
                if (locationMatch != null) fields.setLocationMatch(locationMatch);
                if (deviceScore != null) fields.setDeviceScore(deviceScore);

                if (openAcc != null) {
                        fields.setOpenAcc(openAcc);
                }
                if (pubRec != null) {
                        fields.setPubRec(pubRec);
                }
                if (revolUtil != null) {
                        fields.setRevolUtil(revolUtil);
                }
                if (totalAcc != null) {
                        fields.setTotalAcc(totalAcc);
                }
                if (inqLast6mths != null) {
                        fields.setInqLast6mths(inqLast6mths);
                }
                if (revolBal != null) {
                        fields.setRevolBal(revolBal);
                }
                if (mortAcc != null) {
                        fields.setMortAcc(mortAcc);
                }
                if (accOpenPast24mths != null) {
                        fields.setAccOpenPast24mths(accOpenPast24mths);
                }
                if (pctTlNvrDlq != null) {
                        fields.setPctTlNvrDlq(pctTlNvrDlq);
                }
                if (numAcctsEver120pd != null) {
                        fields.setNumAcctsEver120pd(numAcctsEver120pd);
                }
                if (totCurBal != null) {
                        fields.setTotCurBal(totCurBal);
                }
                if (totalRevHiLim != null) {
                        fields.setTotalRevHiLim(totalRevHiLim);
                }
                if (collections12MthsExMed != null) {
                        fields.setCollections12MthsExMed(collections12MthsExMed);
                }
                
                // Set V3 fields
                if (monthlyIr != null) {
                        fields.setMonthlyIr(monthlyIr);
                }
                if (balance != null) {
                        fields.setBalance(balance);
                }
                if (age != null) {
                        fields.setAge(age);
                }
                if (sex != null) {
                        fields.setSex(sex);
                }
                if (job != null) {
                        fields.setJob(job);
                }


                // Build request DTO - Use Vietnam model defaults from config
                CreditScoreRequest request = CreditScoreRequest.builder()
                                .classifier(classifier != null ? classifier : creditScorecardClientConfig.getDefaultClassifier())
                                .dataset(dataset != null ? dataset : creditScorecardClientConfig.getDefaultDataset())
                                .modelVersion(version != null ? version : creditScorecardClientConfig.getDefaultModelVersion())
                                .features(fields)
                                .build();

                log.debug("Built CreditScoreRequest - classifier: {}, dataset: {}, version: {}, Vietnam model fields: loan_amnt={}, annual_inc={}, dti={}, purpose={}, monthly_ir={}, balance={}",
                                request.getClassifier(), request.getDataset(), request.getModelVersion(),
                                fields.getLoanAmnt(), fields.getAnnualInc(), fields.getDti(), fields.getPurpose(), fields.getMonthlyIr(), fields.getBalance());


                CreditScoreResponse response = creditScorecardHttpClient.predictCreditScore(request);
                return this.toApiJsonSerializer.serialize(response);
        }

        @GET
        @Path("loans/{loanId}/scorecard")
        @Consumes({ MediaType.APPLICATION_JSON })
        @Produces({ MediaType.APPLICATION_JSON })
        @Operation(summary = "Retrieve Scorecard for a Loan", description = "Returns the credit scorecard associated with a loan.")
        @ApiResponses({
                        @ApiResponse(responseCode = "200", description = "OK", content = @Content(schema = @Schema(implementation = CreditScorecard.class)))
        })
        public String getScorecardByLoanId(@PathParam("loanId") @Parameter(description = "loanId") final Long loanId,
                        @Context final UriInfo uriInfo) {
                this.context.authenticatedUser().validateHasReadPermission(this.resourceNameForPermissions);

                java.util.List<CreditScorecard> scorecards = this.creditScorecardRepository.findByLoanIdOrderByIdDesc(loanId);
                
                // Clear circular references for all scorecards
                for (CreditScorecard scorecard : scorecards) {
                        scorecard.setLoan(null);
                        
                        if (scorecard.getRuleBasedScorecard() != null && scorecard.getRuleBasedScorecard().getCriteriaScores() != null) {
                                for (org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteriaScore cs : scorecard.getRuleBasedScorecard().getCriteriaScores()) {
                                        if (cs.getFeature() != null && cs.getFeature().getScorecardFeature() != null && cs.getFeatureName() == null) {
                                                cs.setFeatureName(cs.getFeature().getScorecardFeature().getName());
                                        }
                                        cs.setRuleBasedScorecard(null);
                                        cs.setFeature(null);
                                }
                        }
                }

                final ApiRequestJsonSerializationSettings settings = this.apiRequestParameterHelper
                                .process(uriInfo.getQueryParameters());
                return this.creditScorecardSerializer.serialize(settings, scorecards, new HashSet<>());
        }

        @POST
        @Path("loans/{loanId}/assess")
        @Consumes({ MediaType.APPLICATION_JSON })
        @Produces({ MediaType.APPLICATION_JSON })
        @Operation(summary = "Assess Credit Risk for a Loan", description = "Assess credit risk for a loan and save the result. Supports three scoring methods: 'ml' (Machine Learning - default), 'stat' (Statistical), and 'ruleBased' (Rule-Based). For ML scoring, use Vietnam Credit Scoring Model fields. For statistical scoring, specify scoringModel (linearRegression, polynomialRegression). For rule-based scoring, provide criteriaScores in request body.")
        @ApiResponses({
                        @ApiResponse(responseCode = "200", description = "OK", content = @Content(schema = @Schema(implementation = CreditScorecard.class)))
        })
        public String assessLoanCreditRisk(@PathParam("loanId") @Parameter(description = "loanId") final Long loanId,
                        @QueryParam("scoringMethod") @Parameter(description = "Scoring method: ml (default), stat, or ruleBased") final String scoringMethod,
                        @QueryParam("scoringModel") @Parameter(description = "Scoring model for stat method: linearRegression, polynomialRegression, manova") final String scoringModel,
                        @Parameter(hidden = true) final String apiRequestBodyAsJson,
                        @Context final UriInfo uriInfo) {
                this.context.authenticatedUser().validateHasReadPermission(this.resourceNameForPermissions);

                // Get loan
                Loan loan = this.creditScorecardWritePlatformService.getLoan(loanId);
                
                // Determine scoring method (default to ML)
                String method = (scoringMethod != null) ? scoringMethod.toLowerCase() : "ml";
                
                CreditScorecard scorecard;
                
                switch (method) {
                        case "rulebased":
                                scorecard = handleRuleBasedScoring(loan, apiRequestBodyAsJson);
                                break;
                        case "stat":
                                String model = (scoringModel != null) ? scoringModel : "linearRegression";
                                scorecard = handleStatScoring(loan, apiRequestBodyAsJson, model);
                                break;
                        case "ml":
                        default:
                                scorecard = handleMlScoring(loan, apiRequestBodyAsJson);
                                break;
                }

                // Set loan to null before serialization to avoid Gson serialization issues with JPA entities
                scorecard.setLoan(null);

                final ApiRequestJsonSerializationSettings settings = this.apiRequestParameterHelper
                                .process(uriInfo.getQueryParameters());
                return this.creditScorecardSerializer.serialize(settings, scorecard, new HashSet<>());
        }
        
        /**
         * Handles ML scoring method.
         */
        private CreditScorecard handleMlScoring(Loan loan, String apiRequestBodyAsJson) {
                // Parse optional fields from request body
                MLScorecardFields finalFields = null;
                if (apiRequestBodyAsJson != null && !apiRequestBodyAsJson.trim().isEmpty()) {
                        try {
                                finalFields = parseMLScorecardFields(loan, apiRequestBodyAsJson);
                        } catch (Exception e) {
                                log.warn("Failed to parse custom fields from request body, will use loan data: {}", e.getMessage());
                        }
                }
                
                // Assess credit risk with merged fields if provided, otherwise extract from loan
                if (finalFields != null) {
                        return this.creditScorecardWritePlatformService.assessCreditRisk(loan, finalFields);
                } else {
                        return this.creditScorecardWritePlatformService.assessCreditRisk(loan);
                }
        }
        
        /**
         * Handles Statistical scoring method.
         */
        private CreditScorecard handleStatScoring(Loan loan, String apiRequestBodyAsJson, String scoringModel) {
                // Parse fields from request body or extract from loan
                MLScorecardFields fields = null;
                if (apiRequestBodyAsJson != null && !apiRequestBodyAsJson.trim().isEmpty()) {
                        try {
                                fields = parseMLScorecardFields(loan, apiRequestBodyAsJson);
                        } catch (Exception e) {
                                log.warn("Failed to parse fields for stat scoring, will use loan data: {}", e.getMessage());
                        }
                }
                
                if (fields == null) {
                        fields = this.creditScorecardWritePlatformService.extractFeaturesFromLoan(loan);
                }
                
                return this.creditScorecardWritePlatformService.assessStatCreditRisk(loan, fields, scoringModel);
        }
        
        /**
         * Handles Rule-Based scoring method.
         */
        private CreditScorecard handleRuleBasedScoring(Loan loan, String apiRequestBodyAsJson) {
                java.util.List<org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteriaScore> criteriaScores = new java.util.ArrayList<>();
                
                if (apiRequestBodyAsJson != null && !apiRequestBodyAsJson.trim().isEmpty()) {
                        try {
                                log.info("Received credit score prediction request. Body is null: {}, empty: {}, length: {}", apiRequestBodyAsJson == null, apiRequestBodyAsJson.trim().isEmpty(), apiRequestBodyAsJson.length());
                                final com.google.gson.JsonElement parsedCommand = fromJsonHelper.parse(apiRequestBodyAsJson);
                                if (parsedCommand != null && parsedCommand.isJsonObject()) {
                                        log.info("Parsed command: {}", parsedCommand);
                                        com.google.gson.JsonObject jsonObject = parsedCommand.getAsJsonObject();
                                        log.info("Parsed command: {}", jsonObject);
                                        
                                        // 1. Parse standard nested ruleBasedScorecard structure (existing logic)
                                        if (fromJsonHelper.parameterExists("ruleBasedScorecard", parsedCommand)) {
                                                com.google.gson.JsonObject rbScorecard = jsonObject.getAsJsonObject("ruleBasedScorecard");
                                                log.info("Found ruleBasedScorecard in payload");
                                                if (rbScorecard != null && rbScorecard.has("criteriaScores")) {
                                                        com.google.gson.JsonArray scoresArray = rbScorecard.getAsJsonArray("criteriaScores");
                                                        
                                                        for (com.google.gson.JsonElement scoreElement : scoresArray) {
                                                                com.google.gson.JsonObject scoreObj = scoreElement.getAsJsonObject();
                                                                Long featureId = scoreObj.has("featureId") ? scoreObj.get("featureId").getAsLong() : null;
                                                                String value = scoreObj.has("value") ? scoreObj.get("value").getAsString() : null;
                                                                
                                                                log.info("Parsed rule-based item: featureId={}, value={}", featureId, value);

                                                                if (featureId != null && value != null) {
                                                                        try {
                                                                                // featureId from frontend is scorecardFeature.id, not LoanProductScorecardFeature.id
                                                                                // Need to find LoanProductScorecardFeature by loanProduct and scorecardFeature
                                                                                org.apache.fineract.portfolio.loanproduct.productmix.domain.LoanProductScorecardFeature feature = 
                                                                                        this.loanProductScorecardFeatureRepository.findByLoanProductIdAndScorecardFeatureId(
                                                                                                loan.getLoanProduct().getId(), featureId).orElse(null);
                                                                                
                                                                                if (feature != null) {
                                                                                        org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteriaScore cs = 
                                                                                                new org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteriaScore(feature, value);
                                                                                        criteriaScores.add(cs);
                                                                                        log.info("Added manual criteria score for feature {} (scorecardFeature.id={}), value={}", 
                                                                                                feature.getScorecardFeature() != null ? feature.getScorecardFeature().getName() : "unknown", 
                                                                                                featureId, value);
                                                                                } else {
                                                                                        log.warn("LoanProductScorecardFeature not found for scorecardFeature.id: {} in loanProduct: {}", featureId, loan.getLoanProduct().getId());
                                                                                }
                                                                        } catch (Exception e) {
                                                                                log.error("Error resolving feature {}: {}", featureId, e.getMessage());
                                                                        }
                                                                }
                                                        }
                                                }
                                        }

                                        // 2. Parse flat JSON fields - Map feature names to JSON keys
                                        // This allows sending {"age": 25, "gender": "male"} instead of the complex nested structure
                                        if (loan.getLoanProduct() != null) {
                                                java.util.List<org.apache.fineract.portfolio.loanproduct.productmix.domain.LoanProductScorecardFeature> productFeatures = 
                                                        this.loanProductScorecardFeatureRepository.findByLoanProductId(loan.getLoanProduct().getId());
                                                
                                                if (productFeatures != null) {
                                                        for (org.apache.fineract.portfolio.loanproduct.productmix.domain.LoanProductScorecardFeature feature : productFeatures) {
                                                                if (feature.getScorecardFeature() != null) {
                                                                        String featureName = feature.getScorecardFeature().getName();
                                                                        // Check keys: exact match, camelCase, snake_case
                                                                        String value = null;
                                                                        
                                                                        // Try exact match
                                                                        if (jsonObject.has(featureName)) {
                                                                                value = jsonObject.get(featureName).getAsString();
                                                                        } 
                                                                        // Try lowercase
                                                                        else if (jsonObject.has(featureName.toLowerCase())) {
                                                                                value = jsonObject.get(featureName.toLowerCase()).getAsString();
                                                                        }
                                                                        // Try camelCase (e.g. "Annual Income" -> "annualIncome")
                                                                        else {
                                                                                String camelCase = String.join("", featureName.split(" "));
                                                                                // Better camelCase logic if needed, but simple lowercase check above covers most "age", "gender" cases
                                                                        }
                                                                        
                                                                        // Check specific known mappings for Vietnam model if not found yet
                                                                        if (value == null) {
                                                                                String normalized = featureName.toLowerCase();
                                                                                if (normalized.equals("age") && jsonObject.has("age")) value = jsonObject.get("age").getAsString();
                                                                                else if (normalized.equals("gender") && jsonObject.has("sex")) value = jsonObject.get("sex").getAsString();
                                                                                else if (normalized.equals("gender") && jsonObject.has("gender")) value = jsonObject.get("gender").getAsString();
                                                                        }
                                                                        
                                                                        if (value != null) {
                                                                                log.info("Found flat JSON override for feature '{}': {}", featureName, value);
                                                                                
                                                                                // Create new criteria score
                                                                                org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteriaScore cs = 
                                                                                        new org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteriaScore(feature, value);
                                                                                
                                                                                // Check if we already added this feature from nested structure (nested takes precedence? or this one?)
                                                                                // Let's assume this one takes precedence if it's explicitly in the root, or we just add it 
                                                                                // and let the service merge logic handle duplicates (service uses a Map, so last one wins)
                                                                                criteriaScores.add(cs);
                                                                        }
                                                                }
                                                        }
                                                }
                                        }
                                }
                        } catch (Exception e) {
                                log.warn("Failed to parse rule-based criteria scores: {}", e.getMessage());
                        }
                }
                
                return this.creditScorecardWritePlatformService.assessRuleBasedCreditRisk(loan, criteriaScores);
        }
        
        /**
         * Parse ML Scorecard fields from request body JSON.
         */
        private MLScorecardFields parseMLScorecardFields(Loan loan, String apiRequestBodyAsJson) {
                final com.google.gson.JsonElement parsedCommand = fromJsonHelper.parse(apiRequestBodyAsJson);
                if (parsedCommand == null || !parsedCommand.isJsonObject()) {
                        return null;
                }
                
                final Locale locale = Locale.US;
                
                // Extract Vietnam Credit Scoring Model fields
                BigDecimal loanAmnt = fromJsonHelper.extractBigDecimalNamed("loan_amnt", parsedCommand, locale);
                if (loanAmnt == null) {
                        loanAmnt = fromJsonHelper.extractBigDecimalNamed("loanAmnt", parsedCommand, locale);
                }
                BigDecimal annualInc = fromJsonHelper.extractBigDecimalNamed("annual_inc", parsedCommand, locale);
                if (annualInc == null) {
                        annualInc = fromJsonHelper.extractBigDecimalNamed("annualInc", parsedCommand, locale);
                }
                BigDecimal dti = fromJsonHelper.extractBigDecimalNamed("dti", parsedCommand, locale);
                String purpose = fromJsonHelper.extractStringNamed("purpose", parsedCommand);
                
                String term = fromJsonHelper.extractStringNamed("term", parsedCommand);
                String empLength = fromJsonHelper.extractStringNamed("emp_length", parsedCommand);
                if (empLength == null) {
                        empLength = fromJsonHelper.extractStringNamed("empLength", parsedCommand);
                }
                String homeOwnership = fromJsonHelper.extractStringNamed("home_ownership", parsedCommand);
                if (homeOwnership == null) {
                        homeOwnership = fromJsonHelper.extractStringNamed("homeOwnership", parsedCommand);
                }
                Integer delinq2yrs = fromJsonHelper.extractIntegerNamed("delinq_2yrs", parsedCommand, locale);
                if (delinq2yrs == null) {
                        delinq2yrs = fromJsonHelper.extractIntegerNamed("delinq2yrs", parsedCommand, locale);
                }
                String verificationStatus = fromJsonHelper.extractStringNamed("verification_status", parsedCommand);
                if (verificationStatus == null) {
                        verificationStatus = fromJsonHelper.extractStringNamed("verificationStatus", parsedCommand);
                }

                // Digital Footprint fields
                Integer batteryLevel = fromJsonHelper.extractIntegerNamed("battery_level", parsedCommand, locale);
                if (batteryLevel == null) batteryLevel = fromJsonHelper.extractIntegerNamed("batteryLevel", parsedCommand, locale);
                
                String connectionType = fromJsonHelper.extractStringNamed("connection_type", parsedCommand);
                if (connectionType == null) connectionType = fromJsonHelper.extractStringNamed("connectionType", parsedCommand);
                
                Integer submissionHour = fromJsonHelper.extractIntegerNamed("submission_hour", parsedCommand, locale);
                if (submissionHour == null) submissionHour = fromJsonHelper.extractIntegerNamed("submissionHour", parsedCommand, locale);
                
                Boolean locationMatch = fromJsonHelper.extractBooleanNamed("location_match", parsedCommand);
                if (locationMatch == null) locationMatch = fromJsonHelper.extractBooleanNamed("locationMatch", parsedCommand);
                
                Integer deviceScore = fromJsonHelper.extractIntegerNamed("device_score", parsedCommand, locale);
                if (deviceScore == null) deviceScore = fromJsonHelper.extractIntegerNamed("deviceScore", parsedCommand, locale);

                // Vietnam Bank Churn V3 fields
                BigDecimal monthlyIr = fromJsonHelper.extractBigDecimalNamed("monthly_ir", parsedCommand, locale);
                if (monthlyIr == null) {
                        monthlyIr = fromJsonHelper.extractBigDecimalNamed("monthlyIr", parsedCommand, locale);
                }
                BigDecimal balance = fromJsonHelper.extractBigDecimalNamed("balance", parsedCommand, locale);

                // Legacy fields required by V3 (age, gender -> sex, occupation -> job)
                Integer age = fromJsonHelper.extractIntegerNamed("age", parsedCommand, locale);
                
                String sex = fromJsonHelper.extractStringNamed("sex", parsedCommand);
                if (sex == null) {
                        sex = fromJsonHelper.extractStringNamed("gender", parsedCommand);
                }
                
                String job = fromJsonHelper.extractStringNamed("job", parsedCommand);
                if (job == null) {
                        job = fromJsonHelper.extractStringNamed("occupation", parsedCommand);
                }

                
                // Check if at least one field is provided

                if (loanAmnt == null && annualInc == null && dti == null && purpose == null
                                && term == null && empLength == null && homeOwnership == null
                                && delinq2yrs == null && verificationStatus == null
                                && monthlyIr == null && balance == null && age == null && sex == null && job == null) {
                        return null;
                }
                
                // Extract base fields from loan first
                MLScorecardFields finalFields = this.creditScorecardWritePlatformService.extractFeaturesFromLoan(loan);
                
                // Override with custom fields
                if (loanAmnt != null) finalFields.setLoanAmnt(loanAmnt);
                if (annualInc != null) finalFields.setAnnualInc(annualInc);
                if (dti != null) finalFields.setDti(dti);
                if (purpose != null) finalFields.setPurpose(purpose);
                if (term != null) finalFields.setTerm(term);
                if (empLength != null) finalFields.setEmpLength(empLength);
                if (homeOwnership != null) finalFields.setHomeOwnership(homeOwnership);
                if (delinq2yrs != null) finalFields.setDelinq2yrs(delinq2yrs);
                if (verificationStatus != null) finalFields.setVerificationStatus(verificationStatus);
                
                // Override V3 specific fields
                if (monthlyIr != null) finalFields.setMonthlyIr(monthlyIr);
                if (balance != null) finalFields.setBalance(balance);
                if (age != null) finalFields.setAge(age);
                if (sex != null) finalFields.setSex(sex);
                if (job != null) finalFields.setJob(job);
                
                // Override Digital Footprint fields
                if (batteryLevel != null) finalFields.setBatteryLevel(batteryLevel);
                if (connectionType != null) finalFields.setConnectionType(connectionType);
                if (submissionHour != null) finalFields.setSubmissionHour(submissionHour);
                if (locationMatch != null) finalFields.setLocationMatch(locationMatch);
                if (deviceScore != null) finalFields.setDeviceScore(deviceScore);
                
                return finalFields;
        }
}

