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
 * software distributed under this License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied. See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */
package org.apache.fineract.portfolio.creditscorecard.exceptionmapper;

import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.Response.Status;
import jakarta.ws.rs.ext.ExceptionMapper;
import jakarta.ws.rs.ext.Provider;
import lombok.extern.slf4j.Slf4j;
import org.apache.fineract.infrastructure.core.data.ApiGlobalErrorResponse;
import org.apache.fineract.infrastructure.core.exception.ErrorHandler;
import org.apache.fineract.portfolio.creditscorecard.exception.CreditScorecardNotFoundException;
import org.springframework.context.annotation.Scope;
import org.springframework.stereotype.Component;

/**
 * An {@link ExceptionMapper} to map {@link CreditScorecardNotFoundException} thrown by platform into a HTTP
 * API friendly format.
 *
 * This mapper logs at DEBUG level instead of WARN because not having a scorecard is expected behavior
 * when a loan hasn't been assessed yet.
 */
@Provider
@Component
@Scope("singleton")
@Slf4j
public class CreditScorecardNotFoundExceptionMapper implements ExceptionMapper<CreditScorecardNotFoundException> {

    @Override
    public Response toResponse(final CreditScorecardNotFoundException exception) {
        // Log at DEBUG level since this is expected behavior (loan may not have scorecard yet)
        log.debug("Credit scorecard not found: {}", exception.getMessage());
        
        final ApiGlobalErrorResponse notFoundErrorResponse = ApiGlobalErrorResponse.notFound(
                exception.getGlobalisationMessageCode(),
                exception.getDefaultUserMessage(), 
                exception.getDefaultUserMessageArgs());
        
        return Response.status(Status.NOT_FOUND)
                .entity(notFoundErrorResponse)
                .type(MediaType.APPLICATION_JSON)
                .build();
    }
}


